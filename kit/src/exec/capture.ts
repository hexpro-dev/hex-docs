/**
 * A scratch file for a child's standard output, for the one recipe that needs it.
 *
 * `react-router routes --json` prints the route table with `console.log` and calls
 * `process.exit(0)` on the next line. Node writes to a pipe asynchronously on macOS, so
 * whatever the pipe has not taken when `exit` runs is dropped: measured on Node 22 against
 * `@react-router/dev` 7.18, a table of 82,416 bytes arrived as exactly 65,536 through a
 * pipe, every time, and whole through a file. The reader then saw half a JSON array, and a
 * correct site was reported as one whose route table could not be read. A table under
 * 64 KiB never shows it, which is why it stayed hidden until a consuming site's docs grew
 * past that. On Linux a pipe is written synchronously and the same run is whole, so a
 * build host there would never have reproduced it.
 *
 * Writes to a file are synchronous on every platform, so the child's standard output is
 * pointed at one and read back after the child has gone. Standard error stays a pipe: only
 * its first lines are ever read.
 *
 * What this writes, and the whole of it: one directory made by `mkdtemp` under the OS temp
 * directory (or the root a test passes), one file in it, and both removed by `dispose`,
 * which `runRecipe` calls in a `finally` so a timeout, a failed start or an output over the
 * limit removes them too. Nothing is written in the directory the child runs in.
 * `kit/test/exec/no-write.test.ts` declares this module as a writer in the MCP tool graph
 * and checks that only `exec/run.ts` imports it; `kit/test/exec/capture.test.ts` checks
 * that the directory goes in every one of those cases.
 */

import { closeSync, fstatSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** An open scratch file a child can be handed as its standard output. */
export interface Capture {
	/** The descriptor to pass as the child's standard output. */
	readonly fd: number;
	/**
	 * What the child wrote, or a refusal when it wrote more than `limit` bytes.
	 *
	 * The limit is the caller's `maxBuffer`. A pipe enforces that by killing the child; a
	 * file does not enforce it at all, so it is checked here, by size, before anything is
	 * read into memory.
	 */
	read(limit: number): { readonly text: string } | { readonly refused: string };
	/** Closes the descriptor and removes the directory. Called once, from a `finally`. */
	dispose(): void;
}

/**
 * Makes the directory and opens the file, or says why it could not.
 *
 * A failure is returned rather than thrown, so `runRecipe` can answer it the way it answers
 * a program that did not start: a null status with the reason.
 */
export function openCapture(root: string = tmpdir()): Capture | { readonly failed: string } {
	let directory: string;
	try {
		directory = mkdtempSync(join(root, 'hexdocs-stdout-'));
	} catch (error) {
		return { failed: messageOf(error) };
	}
	const path = join(directory, 'stdout');
	let fd: number;
	try {
		fd = openSync(path, 'wx', 0o600);
	} catch (error) {
		rmSync(directory, { recursive: true, force: true });
		return { failed: messageOf(error) };
	}
	return {
		fd,
		read(limit) {
			const size = fstatSync(fd).size;
			if (size > limit) {
				return {
					refused: `The output was ${size} bytes, more than the ${limit} this call allows.`,
				};
			}
			return { text: readFileSync(path, 'utf8') };
		},
		dispose() {
			try {
				closeSync(fd);
			} finally {
				rmSync(directory, { recursive: true, force: true });
			}
		},
	};
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
