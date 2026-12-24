/**
 * The deny list's exceptions, as the rows `check` and `build` print.
 *
 * An exception turns an error into silence unless something says so, and these rows are the
 * something. So what is held here is that they cannot be lost: a filter does not reach them,
 * the publish path prints them too, and the count is the number of errors the exception took
 * away, measured by running the same tree with the exception and without it.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { materialiseCorpus } from '../../../fixtures/index.js';
import type { CheckRow } from '../../../src/contracts/diagnostics.js';
import type { DenyList } from '../../../src/contracts/project.js';
import { build } from '../../src/commands/build.js';
import { check } from '../../src/commands/check.js';
import { NO_EXEC } from '../../src/exec/run.js';
import { fileWriter } from '../../src/io/write.js';
import { callTool } from '../../src/mcp/server.js';
import { invoke, type CommandOutput, type Ctx } from '../../src/registry/command.js';

const NAME = 'Fabrikam Tap';
const WHY = 'It is an ordinary phrase in that language.';
const EXCEPTED: DenyList['strings'][number] = {
	string: NAME,
	exceptLocales: ['es', 'fr'],
	why: WHY,
};

let root: string;
let corpus: string;

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'hexdocs-deny-'));
	corpus = materialiseCorpus(join(root, 'repo')).root;

	const append = (path: string, text: string): void => {
		const file = join(corpus, 'docs/site', path);
		writeFileSync(file, `${readFileSync(file, 'utf8')}\n${text}\n`);
	};
	// Every way a name can stand on a page: as prose in another case, twice on a line, in
	// inline code, which only the source lines hold, and across a line break, which only the
	// folded prose does.
	append(
		'content/es/index.md',
		'Un fabrikam tap y otro Fabrikam Tap.\n\nTambién `Fabrikam Tap`, y un Fabrikam\nTap partido.',
	);
	append('snippets/es/legend.md', 'Un Fabrikam Tap más.');
	append('content/en/index.md', 'The Fabrikam Tap again.');
}, 60_000);

afterAll(() => {
	if (root !== undefined) rmSync(root, { recursive: true, force: true });
});

function withEntry(entry: DenyList['strings'][number]): void {
	writeFileSync(
		join(corpus, 'docs/docs.private.json'),
		JSON.stringify({ private: 1, strings: [entry], patterns: [] }),
	);
}

function ctx(writes: boolean): Ctx {
	return {
		cwd: root,
		kitVersion: '@hex-pro/docs-kit@0.0.1',
		exec: NO_EXEC,
		write: writes ? fileWriter() : null,
		now: () => new Date('2026-06-01T00:00:00Z'),
		log: () => undefined,
	};
}

function run(command: typeof check | typeof build, args: Record<string, unknown> = {}) {
	return invoke(
		command as typeof check,
		{ root: corpus, ...args },
		ctx(command.writes !== 'nothing'),
	);
}

/** The locale of every error about the name, one for each place. */
function refused(out: CommandOutput): (string | null)[] {
	return (out.envelope?.findings ?? [])
		.filter((one) => one.rule === 'no-competitor-name' && one.message.includes(NAME))
		.map((one) => one.locale)
		.sort();
}

function exceptionRows(out: CommandOutput): CheckRow[] {
	return out.rows.filter((row) => row.id.startsWith('no-competitor-name/'));
}

describe('an exception in the deny list', () => {
	test('takes away exactly the errors its row counts, and no others', async () => {
		withEntry(NAME);
		const before = await run(check);
		expect(refused(before)).toEqual(['en', 'es', 'es', 'es', 'es', 'es']);
		expect(exceptionRows(before)).toEqual([]);

		withEntry(EXCEPTED);
		const after = await run(check);
		expect(refused(after)).toEqual(['en']);

		const [spanish, french, ...more] = exceptionRows(after);
		expect(more).toEqual([]);
		expect(spanish).toMatchObject({
			id: 'no-competitor-name/es',
			status: 'skipped',
			examined: 5,
		});
		expect(spanish?.note).toContain(WHY);
		expect(spanish?.note).toContain('5 place(s) in 2 file(s)');
		// Nothing uses it in French, which is the day to take the exception out again.
		expect(french).toMatchObject({ id: 'no-competitor-name/fr', status: 'skipped', examined: 0 });
		expect(french?.note).toContain('the exception can go');
	});

	test('is reported whatever the run was filtered to', async () => {
		withEntry(EXCEPTED);
		const whole = exceptionRows(await run(check));
		expect(whole).toHaveLength(2);
		for (const filter of [{ locale: ['ja'] }, { severity: 'error' }, { category: ['brand'] }]) {
			expect(exceptionRows(await run(check, filter))).toEqual(whole);
		}
	});

	test('reaches an agent, which is given the data and never the rows', async () => {
		const answer = async () =>
			JSON.parse(await callTool('docs_check', { root: corpus, locale: ['ja'] }, ctx(false))) as {
				exceptions?: CheckRow[];
			};
		withEntry(EXCEPTED);
		expect((await answer()).exceptions).toEqual(exceptionRows(await run(check)));
		withEntry(NAME);
		expect(await answer()).not.toHaveProperty('exceptions');
	});

	test('is reported by build, which is what a publish runs', async () => {
		withEntry(EXCEPTED);
		const built = await run(build, { out: join(root, 'out') });
		expect(exceptionRows(built)).toEqual(exceptionRows(await run(check)));
		expect(exceptionRows(built)).toHaveLength(2);
	});
});
