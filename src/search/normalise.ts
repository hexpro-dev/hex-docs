/**
 * The two foldings a term goes through before it is either indexed or looked up.
 *
 * They are in one module, exported, because the builder in `kit/` and the query in the
 * browser have to fold identically. A term folded one way at build time and another at
 * query time is not an error anyone sees: the lookup misses, the page says there are no
 * results, and it does that in one language on somebody else's machine.
 *
 * `normaliseText` is applied to tokeniser input only. Displayed text is never
 * normalised: the corpus carries U+200F and U+FE0F that are load-bearing on the page,
 * and NFKC would also rewrite the fullwidth forms a Japanese legal document uses on
 * purpose.
 */

import { INDEX_NORMALISATION } from '../contracts/search.js';

/**
 * The normalisation the index header records, applied to text on its way into the
 * tokeniser.
 *
 * The form is read from the contract rather than written here, so an index built under
 * a different form is refused by `assertIndexCompatible` instead of being queried with
 * a folding it was not built with.
 */
export function normaliseText(text: string): string {
	return text.normalize(INDEX_NORMALISATION);
}

/** One character the folding rewrites, and what it becomes. */
export interface ScriptFold {
	codePoint: number;
	name: string;
	/** The code point it folds to, or null when the character is removed outright. */
	to: number | null;
}

/** Consecutive code points that are all removed, for a block of marks with one reason. */
function removed(from: number, to: number, name: string): ScriptFold[] {
	return Array.from({ length: to - from + 1 }, (_, index) => ({
		codePoint: from + index,
		name: `${name} U+${(from + index).toString(16).toUpperCase().padStart(4, '0')}`,
		to: null,
	}));
}

/**
 * The folding neither normalisation form does, as a table of code points.
 *
 * Declared this way for the reason `BANNED_CHARACTERS` in `src/contracts/lint.ts` is:
 * the pattern is derived from the table below, so the set of characters the folding
 * recognises and the set it rewrites cannot drift apart, and no line of this file
 * contains a literal diacritic that a reviewer cannot see.
 *
 * Every entry is a spelling readers leave out or swap when they type a search, and
 * `fixtures/text.ts` measures that neither NFC nor NFKC touches the Arabic ones:
 *
 * - **Arabic.** Writers omit the hamza above an alef constantly, alef maksura and yeh are
 *   interchanged as often, tatweel is justification with no meaning at all, and the
 *   short-vowel marks are optional in almost every register.
 * - **Urdu** has its own yeh, kaf and heh. A keyboard set to Arabic types the Arabic ones,
 *   and the words look the same.
 * - **Hebrew** points are vowels ordinary text leaves out.
 * - **Hindi** writes the nukta of a borrowed sound optionally, and the chandrabindu as an
 *   anusvara. The Bengali nukta is not here: it makes a different letter, which every
 *   writer types.
 * - **Greek** readers type a search without the accents, and the final sigma is the same
 *   letter as the one inside a word.
 * - **Turkish** has two letters i. Lower-casing the dotted capital leaves a combining dot
 *   behind, and the dotless one is typed as a plain i on most keyboards.
 * - **Joiners** decide how two letters are drawn together, in Hindi, Bengali and Urdu, and
 *   say nothing about the word.
 *
 * The marks are also why the folding runs before the tokeniser's walk rather than only on
 * a finished term: the word a reader types carries none of them, so the word in the index
 * has to be the word without them before it is cut into terms.
 */
export const SCRIPT_FOLDS: readonly ScriptFold[] = [
	{ codePoint: 0x0623, name: 'alef with hamza above', to: 0x0627 },
	{ codePoint: 0x0625, name: 'alef with hamza below', to: 0x0627 },
	{ codePoint: 0x0622, name: 'alef with madda above', to: 0x0627 },
	{ codePoint: 0x0671, name: 'alef wasla', to: 0x0627 },
	{ codePoint: 0x0649, name: 'alef maksura', to: 0x064a },
	{ codePoint: 0x0629, name: 'teh marbuta', to: 0x0647 },
	{ codePoint: 0x0640, name: 'tatweel', to: null },
	{ codePoint: 0x064b, name: 'fathatan', to: null },
	{ codePoint: 0x064c, name: 'dammatan', to: null },
	{ codePoint: 0x064d, name: 'kasratan', to: null },
	{ codePoint: 0x064e, name: 'fatha', to: null },
	{ codePoint: 0x064f, name: 'damma', to: null },
	{ codePoint: 0x0650, name: 'kasra', to: null },
	{ codePoint: 0x0651, name: 'shadda', to: null },
	{ codePoint: 0x0652, name: 'sukun', to: null },
	{ codePoint: 0x0670, name: 'superscript alef', to: null },
	{ codePoint: 0x06cc, name: 'farsi yeh', to: 0x064a },
	{ codePoint: 0x06a9, name: 'keheh', to: 0x0643 },
	{ codePoint: 0x06c1, name: 'heh goal', to: 0x0647 },
	{ codePoint: 0x06c2, name: 'heh goal with hamza above', to: 0x0647 },
	{ codePoint: 0x06c3, name: 'teh marbuta goal', to: 0x0647 },
	...removed(0x05b0, 0x05bd, 'hebrew point'),
	...removed(0x05c1, 0x05c2, 'hebrew point'),
	{ codePoint: 0x05c7, name: 'hebrew point qamats qatan', to: null },
	{ codePoint: 0x0901, name: 'devanagari candrabindu', to: 0x0902 },
	{ codePoint: 0x093c, name: 'devanagari nukta', to: null },
	{ codePoint: 0x03ac, name: 'greek alpha with tonos', to: 0x03b1 },
	{ codePoint: 0x03ad, name: 'greek epsilon with tonos', to: 0x03b5 },
	{ codePoint: 0x03ae, name: 'greek eta with tonos', to: 0x03b7 },
	{ codePoint: 0x03af, name: 'greek iota with tonos', to: 0x03b9 },
	{ codePoint: 0x03ca, name: 'greek iota with dialytika', to: 0x03b9 },
	{ codePoint: 0x0390, name: 'greek iota with dialytika and tonos', to: 0x03b9 },
	{ codePoint: 0x03cc, name: 'greek omicron with tonos', to: 0x03bf },
	{ codePoint: 0x03cd, name: 'greek upsilon with tonos', to: 0x03c5 },
	{ codePoint: 0x03cb, name: 'greek upsilon with dialytika', to: 0x03c5 },
	{ codePoint: 0x03b0, name: 'greek upsilon with dialytika and tonos', to: 0x03c5 },
	{ codePoint: 0x03ce, name: 'greek omega with tonos', to: 0x03c9 },
	{ codePoint: 0x03c2, name: 'greek final sigma', to: 0x03c3 },
	{ codePoint: 0x0131, name: 'latin small letter dotless i', to: 0x0069 },
	{ codePoint: 0x0307, name: 'combining dot above', to: null },
	{ codePoint: 0x200c, name: 'zero width non-joiner', to: null },
	{ codePoint: 0x200d, name: 'zero width joiner', to: null },
];

function characterClass(codePoints: readonly number[]): string {
	return `[${codePoints.map((point) => `\\u{${point.toString(16)}}`).join('')}]`;
}

/** Derived, so the pattern and the table cannot disagree about what is folded. */
const FOLD_PATTERN = new RegExp(characterClass(SCRIPT_FOLDS.map((entry) => entry.codePoint)), 'gu');

const REPLACEMENTS: Readonly<Record<string, string>> = Object.fromEntries(
	SCRIPT_FOLDS.map((entry) => [
		String.fromCodePoint(entry.codePoint),
		entry.to === null ? '' : String.fromCodePoint(entry.to),
	]),
);

/**
 * The folding neither normalisation form does.
 *
 * Idempotent by construction: no character the table produces is a character the table
 * matches, so folding folded text changes nothing. That is what lets it be applied to a
 * whole string on the way into the tokeniser and again to each term on the way out
 * without the second pass meaning anything.
 */
export function foldScripts(text: string): string {
	// The pattern is built from the same table as the replacements, so every match has
	// an entry. The assertion is what keeps that fact from turning into a fallback arm
	// that reads as a case somebody considered and that no test can reach.
	return text.replace(FOLD_PATTERN, (character) => REPLACEMENTS[character] as string);
}

/**
 * The exact folding a single term gets before it enters the dictionary.
 *
 * One exported function rather than two call sites doing the same two steps, because
 * the builder and the query have to agree character for character and a divergence here
 * produces no error at all, only a search that quietly stops matching.
 *
 * `toLowerCase` and not `toLocaleLowerCase`: the latter reads the host's locale, so a
 * Turkish build machine would lower-case a capital I to a dotless one and the index
 * would stop matching the same word typed in a browser anywhere else.
 */
export function foldTerm(term: string): string {
	return foldScripts(term.toLowerCase());
}
