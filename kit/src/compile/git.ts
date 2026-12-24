/**
 * What git knows about the tree, read once.
 *
 * Translation staleness is a comparison of committer dates, so this is the only source
 * of truth for how fresh a page is. Two things about that are worth stating where the
 * reading happens rather than where it is used.
 *
 * **One walk, not one call per file.** A fourteen-hundred-file project would otherwise
 * spawn fourteen hundred processes on a runner, and the answer is the same: walking the
 * log once and taking the first commit that touched each path is what `git log -1 --
 * <path>` does, once per path, from the same data. That sentence was false for merge
 * commits until `--diff-merges=combined` was added below, and the equivalence test could
 * not see it because the fixture history was linear. Both are fixed; the comment at the
 * option says which case each way of walking gets wrong.
 *
 * **A second walk for the first date.** When a file first appeared is a different question
 * from when it last changed, and the first walk cannot answer it: it names a renamed file
 * only by its new name, so a page moved between directories would be dated to the move.
 * The second walk lists adds and renames only, and its parse follows each rename back.
 *
 * **A shallow clone is refused rather than reported.** `actions/checkout` defaults to
 * `fetch-depth: 1`, and in a shallow clone every file carries the same commit date, so
 * English is never newer than anything and the whole corpus reads `current`. That is
 * the wrong answer that looks fine, which is the only kind worth refusing over.
 */

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import type { ReadRecipeId } from '../exec/recipes.js';
import { runRecipe } from '../exec/run.js';

/** ISO 8601 with a local offset, as `%cI` emits it, normalised to UTC to the second. */
export function toUtcTimestamp(iso: string): string {
	return new Date(iso).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * The five reads this module makes, by recipe id rather than by argv.
 *
 * These were `execFileSync('git', args)` calls with fixed argv arrays, which was safe
 * and was the only place in the package that started a process outside the exec table.
 * A guard with one caller outside it is a guard whose scan cannot be exemption free, so
 * the caller moved rather than the guard growing an exception.
 *
 * `kit/test/compile/project.test.ts` asserts the walk still matches a per-file
 * `git log -1`, which is what proves the move changed no answer.
 */
function git(root: string, id: ReadRecipeId, holes: readonly string[] = []): string {
	const result = runRecipe(id, holes, { cwd: root });
	if (result.status !== 0) {
		throw new Error(`git (${id}) exited ${result.status ?? 'without a status'}: ${result.stderr}`);
	}
	return result.stdout;
}

/**
 * `git`, with a non-zero exit turned into `undefined`.
 *
 * Only used for the first call, which is what decides whether there is any history to
 * read at all. Every later call is made against a repository that has already answered
 * `rev-parse HEAD`, so a failure there is a real fault and is left to throw.
 */
function gitOrUndefined(root: string, id: ReadRecipeId): string | undefined {
	try {
		return git(root, id);
	} catch {
		return undefined;
	}
}

/** The repository root at or above `from`, or `undefined` when there is not one. */
export function findRepositoryRoot(from: string): string | undefined {
	let current = resolve(from);
	for (;;) {
		if (existsSync(resolve(current, '.git'))) return current;
		const parent = dirname(current);
		if (parent === current) return undefined;
		current = parent;
	}
}

export interface RepositoryState {
	root: string;
	/** 40 lower-case hex. */
	head: string;
	/** The head commit's committer date, normalised to UTC. */
	headTimestamp: string;
	shallow: boolean;
	/** Repo-relative path to the committer date of the last commit that touched it. */
	dates: Map<string, string>;
	/** Repo-relative path to that same commit, 40 lower-case hex. One key set with `dates`. */
	commits: Map<string, string>;
	/**
	 * Repo-relative path to the committer date of the commit that added it, following
	 * renames back. Empty in a shallow clone, where the oldest commit present lists every
	 * file as added and the answer would be the clone depth rather than the history.
	 */
	created: Map<string, string>;
}

/**
 * The record separator both log walks' `--format` opens each commit with.
 *
 * It has to be the same character `READ_RECIPES['git.log-walk']` and
 * `READ_RECIPES['git.log-adds']` put in their format strings. The argv is there and the
 * parse is here, and they are two halves of one decision, so each says so.
 */
const COMMIT_MARKER = '\u0001';

/**
 * Reads the head, the shallow flag, and two committer dates per path: the last change and
 * the add.
 *
 * Paths git has never seen are absent from both maps rather than defaulting to the head's
 * date. An uncommitted file has no history, and giving it one would make a page written
 * this morning look as fresh as the source it has not been compared against yet.
 */
export function readRepository(from: string): RepositoryState | undefined {
	const root = findRepositoryRoot(from);
	if (root === undefined) return undefined;

	// A repository with no commits has a `.git` directory and an unborn HEAD, so the
	// root is found and `rev-parse HEAD` exits 128. That is a state a real app repository
	// passes through: `git init` then `hexdocs init` before anything is committed. It is
	// reported as no repository, because that is what it is for this purpose: no path has
	// a date, so no page can be compared against its source. The caller then says so in
	// one sentence naming the directory, where letting the throw through says it in a
	// child process stack trace with no file and no line.
	const head = gitOrUndefined(root, 'git.head')?.trim();
	if (head === undefined || head === '') return undefined;
	const headTimestamp = toUtcTimestamp(git(root, 'git.head-date').trim());
	const shallow = git(root, 'git.is-shallow').trim() === 'true';

	const dates = new Map<string, string>();
	const commits = new Map<string, string>();
	// `--diff-merges=combined` is the option that makes the equivalence above true. A
	// plain `--name-only` walk prints no file names for a merge commit at all, so a file
	// whose most recent change was the merge's own conflict resolution is attributed to
	// whichever older commit last named it. Measured: a source page resolved in a merge
	// dated 2026-06-01 came back as 2026-01-20, four months early, so every translation of
	// it read `current` when all six were stale. That is the error this module exists to
	// refuse, arriving through the one commit shape the walk could not see.
	//
	// `--first-parent` was the other candidate and it is wrong in the other direction: it
	// attributes a file changed only on a side branch to the merge date, which for a
	// translation merged after its source changed turns a stale page into a current one.
	// The combined diff lists a merge's files only where it differs from every parent,
	// which is exactly git's own history simplification, so both cases match `git log -1`.
	// Measured against it on a conflict resolution and a side-branch-only file.
	const log = git(root, 'git.log-walk');
	let current: { commit: string; at: string } | undefined;
	for (const line of log.split('\n')) {
		if (line.startsWith(COMMIT_MARKER)) {
			const [commit = '', date = ''] = line.slice(1).trim().split(' ');
			current = { commit, at: toUtcTimestamp(date) };
			continue;
		}
		const path = line.trim();
		if (path === '' || current === undefined) continue;
		// The log is newest first, so the first time a path appears is the last commit
		// that touched it. Later appearances are older and must not overwrite it.
		if (dates.has(path)) continue;
		dates.set(path, current.at);
		commits.set(path, current.commit);
	}

	return {
		root,
		head,
		headTimestamp,
		shallow,
		dates,
		commits,
		created: shallow ? new Map() : firstAdds(git(root, 'git.log-adds')),
	};
}

/**
 * The date each path was added, from the adds-and-renames walk, following renames back.
 *
 * For one path, the answer is the most recent commit that added the file under the name it
 * had then, which is what `git log --follow --diff-filter=A -1 -- <path>` prints, for every
 * path at once and with one deliberate difference.
 *
 * **The most recent add, not the oldest.** When `guide/scan.md` is moved to `guide/read.md`
 * and a new page is later written at `guide/scan.md`, following the new page back reaches
 * through the old one's history to the first `scan.md`, so its oldest add is the day the
 * other page was written. The most recent add is the new page's own. A file deleted and
 * restored is dated by the restore for the same reason: the walk cannot tell a restored page
 * from a new one with an old name.
 *
 * **Renames, not copies.** `--follow` turns on copy detection for the path it follows, so a
 * translation started as a copy of its English page is followed into the English page and
 * dated by its add, months before the translation existed. Measured: a French file committed
 * as a byte copy of the English one comes back with the English date. This walk detects
 * renames only, so a copy is a new file and carries its own add, which is the date that
 * language's page was first published.
 *
 * The walk is newest first and lists no parent before its children, so a path's history is
 * read from the present backwards. `following` maps a name a file had in the past to the path
 * it has now, and holds only files whose add has not been reached yet:
 *
 * - `A name`: the add of whichever file currently goes by `name` in the history, or of
 *   `name` itself the first time it appears. A name already dated is an earlier file that
 *   had it, and is skipped.
 * - `R old new`: the file at `new` was called `old` before this commit, so its add is looked
 *   for under `old` in older commits. A rename into a name already dated is that earlier
 *   file's move and is skipped as well.
 *
 * Every entry in one commit names a path as it is after that commit, and a rename's old name
 * is a path before it. So the old names a commit's renames introduce are held back until the
 * commit is read, or an add in the same commit could be taken for the add of a file it only
 * shares a name with.
 *
 * The map can hold paths that no longer exist, a file added and later deleted, exactly as
 * `dates` can. A caller asks only about files in the tree.
 */
export function firstAdds(log: string): Map<string, string> {
	const created = new Map<string, string>();
	const following = new Map<string, string>();
	let pending: [string, string][] = [];
	let current: string | undefined;
	const settle = (): void => {
		for (const [name, owner] of pending) following.set(name, owner);
		pending = [];
	};
	for (const line of log.split('\n')) {
		if (line.startsWith(COMMIT_MARKER)) {
			settle();
			current = toUtcTimestamp(line.slice(1).trim());
			continue;
		}
		if (line.trim() === '' || current === undefined) continue;
		const [status = '', from = '', to] = line.split('\t');
		const named = status === 'A' ? from : status.startsWith('R') ? to : undefined;
		if (named === undefined) continue;
		const owner = following.get(named) ?? (created.has(named) ? undefined : named);
		following.delete(named);
		if (owner === undefined) continue;
		if (status === 'A') created.set(owner, current);
		else pending.push([from, owner]);
	}
	return created;
}
