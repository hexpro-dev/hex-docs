/**
 * What a status glyph says, in words, in each language.
 *
 * The `status` node exists because `chip-support-matrix.md` carries 86 glyphs that are
 * data rather than decoration, and `ast.ts` lists the three things that break if they
 * stay as text. Two of those three are closed here rather than in the renderer: a
 * screen reader announces a word instead of "white heavy check mark", and the search
 * index carries a real term so that a search for "supported" matches a row.
 *
 * It ships in the package in every language for the same reason every other UI
 * string does. `kcalc-web/front` has no i18next and no shared locale package, so a
 * table the consumer had to supply would be a table one of the two consumers would not
 * have, and the cell would render blank on the site that forgot.
 *
 * The words live with the rest of each language's set under `locales/`, and this table is
 * read out of them for the compiler, which writes a status into the search index as a word.
 */

import type { StatusValue } from '../contracts/ast.js';
import { LOCALES, type Locale } from '../contracts/locales.js';
import { SHELLS } from './locales/index.js';

export const STATUS_LABELS = Object.fromEntries(
	LOCALES.map((locale) => [locale, SHELLS[locale].status]),
) as Record<Locale, Record<StatusValue, string>>;

/** The label for one value in one locale. Total: every locale carries every value. */
export function statusLabel(locale: Locale, value: StatusValue): string {
	return SHELLS[locale].status[value];
}
