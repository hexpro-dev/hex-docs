/**
 * A program that exits straight after printing, read through `runRecipe`.
 *
 * `react-router routes --json` prints its table and calls `process.exit(0)` on the next
 * line. On macOS a pipe drops whatever it has not taken by then, so a table over 64 KiB
 * arrived as exactly 65,536 bytes and the reader saw half a JSON array. The recipe now
 * declares `stdoutToFile`, and these tests drive it against a stand-in: a few lines of Node
 * put where the recipe looks for the binary, `node_modules/.bin/react-router` under the
 * cwd, so the real argv is spawned and nothing is faked below `runRecipe`.
 *
 * On Linux a pipe is written synchronously, so the first test passes there with or without
 * the file. It is the macOS run that fails without it, at 65,536.
 *
 * Every run gets its own scratch root, so "the directory is gone" is a check on an empty
 * directory rather than a search of the shared temp directory, which other tests use.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { runRecipe } from '../../src/exec/run.js';

/** Rows shaped like a route table, over three times 64 KiB. */
const ROWS = Array.from({ length: 2000 }, (_, index) => ({
	id: `routes/docs.page-${index}`,
	path: `docs/guide/page-${index}`,
	file: `routes/docs.page-${index}.tsx`,
}));
const TABLE = `${JSON.stringify(ROWS, null, 2)}\n`;

let base: string;
let site: string;
let scratch: string;

/** Puts a stand-in for react-router where the recipe looks for it. */
function standIn(body: string): void {
	const bin = join(site, 'node_modules', '.bin');
	mkdirSync(bin, { recursive: true });
	const path = join(bin, 'react-router');
	writeFileSync(path, `#!${process.execPath}\n${body}\n`);
	chmodSync(path, 0o755);
}

/** Every path under `directory`, relative to it, sorted. */
function tree(directory: string): string[] {
	return readdirSync(directory, { recursive: true, encoding: 'utf8' }).sort();
}

/**
 * A directory that takes a scratch directory but no file inside one.
 *
 * Nested until `mkdtemp` in the next level down is refused for the length of its path, two
 * characters at a time at the end. The scratch directory then fits with at most one character
 * to spare, and `/stdout` does not. The limit is found rather than written down, because it
 * is 1,024 on macOS and 4,096 on Linux.
 */
function rootWithNoRoomForAFile(): string {
	let root = scratch;
	for (const length of [100, 1]) {
		for (;;) {
			const next = join(root, 'd'.repeat(length));
			try {
				mkdirSync(next);
				rmSync(mkdtempSync(join(next, 'hexdocs-stdout-')), { recursive: true });
			} catch {
				if (existsSync(next)) rmSync(next, { recursive: true });
				break;
			}
			root = next;
		}
	}
	return root;
}

beforeEach(() => {
	base = mkdtempSync(join(tmpdir(), 'hexdocs-capture-test-'));
	site = join(base, 'site');
	scratch = join(base, 'scratch');
	mkdirSync(site);
	mkdirSync(scratch);
});

afterEach(() => {
	rmSync(base, { recursive: true, force: true });
});

describe('react-router.routes takes its output through a file', () => {
	test('a table over 64 KiB printed just before process.exit arrives whole', () => {
		expect(Buffer.byteLength(TABLE)).toBeGreaterThan(3 * 65_536);
		standIn(`console.log(${JSON.stringify(JSON.stringify(ROWS, null, 2))});\nprocess.exit(0);`);

		const result = runRecipe('react-router.routes', [], { cwd: site, scratchRoot: scratch });

		expect(result.status).toBe(0);
		expect(result.stdout.length).toBe(TABLE.length);
		expect(JSON.parse(result.stdout)).toEqual(ROWS);
	});

	test('the program gets the argv the recipe names, and its exit status and stderr come back', () => {
		standIn(
			"process.stdout.write(JSON.stringify(process.argv.slice(2)));\nprocess.stderr.write('refused: a duplicate route id\\n');\nprocess.exit(3);",
		);

		const result = runRecipe('react-router.routes', [], { cwd: site, scratchRoot: scratch });

		expect(result.status).toBe(3);
		expect(JSON.parse(result.stdout)).toEqual(['routes', '--json']);
		expect(result.stderr).toBe('refused: a duplicate route id\n');
	});

	test('the scratch directory is gone after the run, and nothing is written in the site', () => {
		standIn(`console.log(${JSON.stringify(JSON.stringify(ROWS))});\nprocess.exit(0);`);
		const before = tree(site);

		runRecipe('react-router.routes', [], { cwd: site, scratchRoot: scratch });

		expect(readdirSync(scratch)).toEqual([]);
		expect(tree(site)).toEqual(before);
	});

	test('an output over maxBuffer is refused with a null status, and the directory still goes', () => {
		standIn(`console.log(${JSON.stringify(JSON.stringify(ROWS))});\nprocess.exit(0);`);

		const result = runRecipe('react-router.routes', [], {
			cwd: site,
			scratchRoot: scratch,
			maxBuffer: 1024,
		});

		expect(result.status).toBeNull();
		expect(result.stdout).toBe('');
		expect(result.stderr).toMatch(/more than the 1024 this call allows/);
		expect(readdirSync(scratch)).toEqual([]);
	});

	test('a program that is not there answers a null status, and the directory still goes', () => {
		const result = runRecipe('react-router.routes', [], { cwd: site, scratchRoot: scratch });

		expect(result.status).toBeNull();
		expect(result.stderr).toMatch(/ENOENT/);
		expect(readdirSync(scratch)).toEqual([]);
	});

	test('a program past its timeout answers a null status, and the directory still goes', () => {
		standIn('setTimeout(() => {}, 60_000);');

		const result = runRecipe('react-router.routes', [], {
			cwd: site,
			scratchRoot: scratch,
			timeoutMs: 300,
		});

		expect(result.status).toBeNull();
		expect(result.stderr).toMatch(/ETIMEDOUT/);
		expect(readdirSync(scratch)).toEqual([]);
	});

	test('a scratch directory that cannot be made answers a null status with the reason, and spawns nothing', () => {
		standIn("require('node:fs').writeFileSync('ran', '');");
		const missing = join(base, 'no-such-directory');

		const result = runRecipe('react-router.routes', [], { cwd: site, scratchRoot: missing });

		expect(result.status).toBeNull();
		expect(result.stderr).toMatch(
			/^Could not make a file to take the output of "react-router\.routes": /,
		);
		expect(existsSync(join(site, 'ran'))).toBe(false);
		expect(existsSync(missing)).toBe(false);
	});

	test('a file that cannot be made in the scratch directory answers the same way, and the directory still goes', () => {
		standIn("require('node:fs').writeFileSync('ran', '');");
		const root = rootWithNoRoomForAFile();

		const result = runRecipe('react-router.routes', [], { cwd: site, scratchRoot: root });

		expect(result.status).toBeNull();
		// `open` and not `mkdtemp`: the directory was made, so there was one to remove.
		expect(result.stderr).toMatch(
			/^Could not make a file to take the output of "react-router\.routes": ENAMETOOLONG: .*, open /,
		);
		expect(readdirSync(root)).toEqual([]);
		expect(existsSync(join(site, 'ran'))).toBe(false);
	});
});
