/**
 * Whether a translation still says what its source says.
 *
 * Two answers, and the file chooses which. Without a comparison note the committer dates
 * decide: a translation last touched before its source is stale. With one, the note decides
 * alone: it names the source text the translation was compared with, and it holds for
 * exactly as long as the source is that text.
 *
 * The note is for the page somebody compared with a changed source and left as it was,
 * because the change was a spelling or a sentence the translation already said. Dates cannot
 * record that. Its file has nothing to commit, so it stayed stale and its reader was told so.
 *
 * **It names the text and not a commit.** The commit that last changed a file is a different
 * one after a squash or a move, with the same words in it, and after a merge that took one
 * side whole it can name a version nobody publishes. The words are what was compared.
 *
 * It asks for a reason and nothing in the kit writes it. `sourceDigest` was a hash one
 * command could refresh over pages nobody had read, and it was removed for that.
 */

import { createHash } from 'node:crypto';

import type { TranslationState } from '../../../src/contracts/frontmatter.js';
import type { Locale } from '../../../src/contracts/locales.js';
import { SOURCE_LOCALE } from '../../../src/contracts/locales.js';

import { raw } from './types.js';
import type { FrontMatterBlock, RawFinding } from './types.js';

/**
 * How much of an id a finding prints.
 *
 * Not twelve, although git would take it. One id in 280 starts with twelve decimal digits,
 * and the deny list `hexdocs scaffold` writes refuses twelve digits standing alone as an AWS
 * account number, so an author who copied the line would be told off for it.
 */
export const PRINTED_ID = 16;

const SOURCE_ID = /^[0-9a-f]{16,40}$/;

/** The id git gives a file with this text, so `git show` and `git diff` take it as it is. */
export function sourceId(text: string): string {
	const bytes = Buffer.from(text, 'utf8');
	return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/** The two halves of a front matter block that say whether a key is there and what it holds. */
type FrontMatter = Pick<FrontMatterBlock, 'data' | 'keyLines'>;

/** The committer dates of a translation and its source, where git has them. */
export interface CommitterDates {
	own: string | undefined;
	source: string | undefined;
}

/** Declared, whether or not the reader could take the value beside it. */
const declares = (front: FrontMatter, key: string): boolean => Object.hasOwn(front.keyLines, key);

function reasonIn(front: FrontMatter): string | undefined {
	const reason = front.data['unchangedBecause'];
	return typeof reason === 'string' && reason.trim() !== '' ? reason : undefined;
}

/** `current` or `stale` for a translation that is neither missing nor scaffolded. */
export function freshnessOf(
	front: FrontMatter,
	sourceText: string,
	dates: CommitterDates,
): Extract<TranslationState, 'current' | 'stale'> {
	if (!declares(front, 'comparedWith')) {
		// A file git has never seen has nothing to be compared by.
		if (dates.source === undefined || dates.own === undefined) return 'current';
		return dates.own < dates.source ? 'stale' : 'current';
	}
	// The dates are not asked as well. A later commit that corrects a comma in the
	// translation would otherwise turn a page compared with an older source current again,
	// which is the hole the dates have and a page with a note does not.
	const compared = front.data['comparedWith'];
	return typeof compared === 'string' &&
		SOURCE_ID.test(compared) &&
		sourceId(sourceText).startsWith(compared) &&
		reasonIn(front) !== undefined
		? 'current'
		: 'stale';
}

/** The two keys a comparison note is made of. */
export const NOTE_KEYS: ReadonlySet<string> = new Set(['comparedWith', 'unchangedBecause']);

/** The source file a translation is graded against, as a finding has to name it. */
export interface SourceFile {
	text: string;
	/** Relative to the repository root, which is where the command in the finding runs. */
	repoPath: string;
}

const REASON_LINE = 'unchangedBecause: with the reason in a sentence, on one line';

/**
 * What a stale translation's finding says, for a page or a snippet.
 *
 * It prints the line to write, and it says only what is true of the lines already there: a
 * key that is present is never one to add, because the reader refuses a key given twice.
 */
export function staleFinding(
	subject: string,
	front: FrontMatter,
	source: SourceFile,
): { message: string; remediation: string } {
	const id = sourceId(source.text).slice(0, PRINTED_ID);
	const compared = front.data['comparedWith'];
	const hasReason = declares(front, 'unchangedBecause');

	if (!declares(front, 'comparedWith')) {
		return {
			message: `${subject} is older than its source.`,
			remediation: `Retranslate it. If you have compared it with the source and nothing needs to change, add ${
				hasReason
					? `comparedWith: ${id} beside the reason that is already in its front matter.`
					: `two lines to its front matter: comparedWith: ${id} and ${REASON_LINE}.`
			}`,
		};
	}
	if (typeof compared !== 'string' || !SOURCE_ID.test(compared)) {
		return {
			message: `${subject} has a comparedWith that is not an id, so it does not count as compared.`,
			remediation: `Write comparedWith: ${id}, without quotes, if the source as it stands is what you compared it with.`,
		};
	}
	if (!sourceId(source.text).startsWith(compared)) {
		return {
			message: `${subject} was compared with ${compared}, and its source has changed since.`,
			// The file and not its id. The file may not be committed yet, and git knows an id
			// only for text it has stored.
			remediation: `See what changed with git diff ${compared} ${source.repoPath}, from the top of the repository, and compare again. If the translation still holds, set comparedWith: ${id} and say why in unchangedBecause. If you retranslate it, remove both lines.`,
		};
	}
	return hasReason
		? {
				message: `${subject} has an unchangedBecause that cannot be read as a reason.`,
				remediation: `Write that line again: ${REASON_LINE}, and in double quotes if it has a colon in it.`,
			}
		: {
				message: `${subject} says what it was compared with and gives no reason for leaving it unchanged.`,
				remediation: `Add ${REASON_LINE}.`,
			};
}

/**
 * A comparison note where it says nothing: on a source file, or a reason with no id.
 *
 * The schemas take both keys on any file, because they see one file and not which locale it
 * is in. An id with no reason is not here. That file is graded stale, and its finding says
 * what is missing.
 */
export function misplacedNote(
	front: FrontMatter,
	file: string,
	locale: Locale,
	source: SourceFile | undefined,
): RawFinding[] {
	const key = [...NOTE_KEYS].find((one) => declares(front, one));
	if (key === undefined) return [];
	const at: RawFinding['location'] = { kind: 'file', file, line: front.keyLines[key] as number };
	if (locale === SOURCE_LOCALE) {
		return [
			raw(
				'front-matter-invalid',
				at,
				locale,
				`${key}: a source file is not compared with anything.`,
				{
					remediation:
						'Remove it here. It belongs in the translation that was compared with this file.',
				},
			),
		];
	}
	if (key === 'comparedWith') return [];
	const id = source === undefined ? '' : ` ${sourceId(source.text).slice(0, PRINTED_ID)}`;
	return [
		raw(
			'front-matter-invalid',
			at,
			locale,
			'unchangedBecause: there is no comparedWith beside it, so the reason belongs to no comparison.',
			{
				remediation: `Add comparedWith:${id} if the source as it stands is what you compared it with. Remove this line if the text has been retranslated.`,
			},
		),
	];
}
