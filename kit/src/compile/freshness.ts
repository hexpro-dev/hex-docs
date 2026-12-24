/**
 * Whether a translation still says what its source says.
 *
 * Two answers, and the file chooses which. Without a comparison note the committer dates
 * decide: a translation last touched before its source is stale. With one, the note decides
 * alone: it names the commit that last changed the source, and it holds for exactly as long
 * as that is still the last one.
 *
 * The note is for the page somebody compared with a changed source and left as it was,
 * because the change was a spelling or a sentence the translation already said. Dates cannot
 * record that. Its file has nothing to commit, so it stayed stale and its reader was told so.
 *
 * It asks for a reason and nothing in the kit writes it. `sourceDigest` was a marker one
 * command could refresh over pages nobody had read, and it was removed for that.
 */

import type { TranslationState } from '../../../src/contracts/frontmatter.js';

import type { RepositoryState } from './git.js';

/** Long enough that a prefix is one commit, and what the findings print. */
export const COMMIT_ABBREVIATION = 12;

const COMMIT = /^[0-9a-f]{12,40}$/;

/** What git knows about one file: the last commit that touched it, and when. */
export interface LastChange {
	commit: string;
	/** Committer date, UTC, second precision. */
	at: string;
}

/** The last change to a file, or nothing for one git has never seen. */
export function lastChangeOf(
	repository: RepositoryState | undefined,
	document: { readonly repoPath: string } | undefined,
): LastChange | undefined {
	if (document === undefined) return undefined;
	const at = repository?.dates.get(document.repoPath);
	const commit = repository?.commits.get(document.repoPath);
	return at === undefined || commit === undefined ? undefined : { commit, at };
}

type FrontMatterData = Readonly<Record<string, unknown>>;

function reasonIn(front: FrontMatterData): string | undefined {
	const reason = front['unchangedBecause'];
	return typeof reason === 'string' && reason.trim() !== '' ? reason : undefined;
}

/** `current` or `stale` for a translation that is neither missing nor scaffolded. */
export function freshnessOf(
	front: FrontMatterData,
	own: LastChange | undefined,
	source: LastChange | undefined,
): Extract<TranslationState, 'current' | 'stale'> {
	// A file git has never seen has nothing to be compared by. `bundle-file-undated` says so.
	if (source === undefined || own === undefined) return 'current';
	const compared = front['comparedWith'];
	if (compared === undefined) return own.at < source.at ? 'stale' : 'current';
	// The dates are not asked as well. A later commit that corrects a comma in the
	// translation would otherwise turn a page compared with an older source current again,
	// which is the hole the dates have and a page with a note does not.
	return typeof compared === 'string' &&
		COMMIT.test(compared) &&
		source.commit.startsWith(compared) &&
		reasonIn(front) !== undefined
		? 'current'
		: 'stale';
}

/**
 * What a stale translation's finding says, for a page or a snippet.
 *
 * It names the commit to write, so the note can be made from the message and nobody has to
 * work out which commit counts.
 */
export function staleFinding(
	subject: string,
	front: FrontMatterData,
	source: LastChange | undefined,
): { message: string; remediation: string } {
	const commit = source?.commit.slice(0, COMMIT_ABBREVIATION) ?? 'the last commit to its source';
	const compared = front['comparedWith'];
	if (compared === undefined) {
		return {
			message: `${subject} is older than its source.`,
			remediation: `Retranslate it. If you have compared it with the source and nothing needs to change, add two lines to its front matter: comparedWith: "${commit}", and unchangedBecause: with the reason in a sentence.`,
		};
	}
	if (reasonIn(front) === undefined) {
		return {
			message: `${subject} names the commit it was compared with and gives no reason for leaving it unchanged.`,
			remediation: `Add unchangedBecause: with the reason in a sentence. The source last changed in ${commit}.`,
		};
	}
	return {
		message: `${subject} was compared with ${String(compared)}, and its source last changed in ${commit}.`,
		remediation: `Compare it again. If it still holds, set comparedWith: "${commit}" and say why in unchangedBecause. If you retranslate it, remove both lines.`,
	};
}
