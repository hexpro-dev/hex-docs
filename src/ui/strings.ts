/**
 * Every word this package says, in every language it publishes.
 *
 * It ships inside the package rather than being supplied by the consumer, and the reason
 * is not convenience. `kcalc-web/front` has no i18next and no shared locale package, and
 * `hex-web` runs `check-locales.mjs`, which compares its locale files key for key in both
 * directions, so a chrome key this package needed would be an edit to every one of them in
 * one consumer and an invented mechanism in the other. Keeping the strings here is what
 * makes installing documentation need no locale-file edits at all.
 *
 * One file per language under `locales/`, because a translator works in one language and a
 * reviewer reads one diff. This module joins them, and is for the server and the toolchain:
 * the renderer takes a single language's set from the page data (`shell.ts` says why).
 *
 * ## Why the names, months and plural rules are tables and not `Intl`
 *
 * `Intl` answers from whatever ICU the runtime was built with, so a server on one Node and a
 * browser on another can disagree about a string the reader sees, which is a hydration
 * mismatch in the one place a mismatch is most visible: a notice that says the page is not
 * translated.
 */

import type { CalloutKind } from '../contracts/ast.js';
import { LOCALES, type Locale } from '../contracts/locales.js';
import { SHELLS } from './locales/index.js';
import type { PluralForms } from './plural.js';
import {
	PLURAL_KEYS,
	shellDate,
	shellPlural,
	shellText,
	type DateFormat,
	type PluralKey,
	type ShellStrings,
	type UiKey,
} from './shell.js';

export * from './shell.js';

/** One language's whole set, which is what a page is sent. */
export function shellStrings(locale: Locale): ShellStrings {
	return SHELLS[locale];
}

/** One field of every language's set, as the table the tests and the toolchain read. */
function table<T>(pick: (shell: ShellStrings) => T): Record<Locale, T> {
	return Object.fromEntries(LOCALES.map((locale) => [locale, pick(SHELLS[locale])])) as Record<
		Locale,
		T
	>;
}

export const UI_STRINGS: Record<Locale, Record<UiKey, string>> = table((shell) => shell.ui);

export const CALLOUT_LABELS: Record<Locale, Record<CalloutKind, string>> = table(
	(shell) => shell.callouts,
);

export const PLURAL_STRINGS = Object.fromEntries(
	PLURAL_KEYS.map((key) => [key, table((shell) => shell.plurals[key])]),
) as Record<PluralKey, Record<Locale, PluralForms>>;

export const DATE_FORMATS: Record<Locale, DateFormat> = table((shell) => shell.date);

/** `shellDate`, for a caller holding a locale rather than a set. */
export function formatDocsDate(locale: Locale, timestamp: string): string {
	return shellDate(SHELLS[locale], timestamp);
}

/**
 * Forms that deliberately carry no `{count}`.
 *
 * Declared rather than tolerated, and checked in both directions by the string test, so a
 * translation that quietly dropped the number is a failure and this one is a decision.
 *
 * Arabic's one and two are the only cases. The language expresses "two" in the noun's own
 * form, so a reader expects the bare word: keeping the numeral would give "2 minutes-dual",
 * which is redundant, and using the singular noun with the numeral would disagree with it,
 * which is worse. One is written as a word after the noun, and its category holds the number
 * 1 and nothing else, so no count is lost.
 */
export const TOKENLESS_PLURAL_FORMS = [
	{
		locale: 'ar',
		category: 'one',
		why: 'Arabic writes one as a word after the noun, and the category is only ever 1.',
	},
	{
		locale: 'ar',
		category: 'two',
		why: 'Arabic marks the dual in the noun, so the numeral is not written.',
	},
] as const;

/** One interface string, interpolated. Total: every locale carries every key. */
export function uiString(
	locale: Locale,
	key: UiKey,
	values?: Readonly<Record<string, string>>,
): string {
	return shellText(SHELLS[locale], key, values);
}

/** The default heading for a callout whose author supplied none. */
export function calloutLabel(locale: Locale, kind: CalloutKind): string {
	return SHELLS[locale].callouts[kind];
}

/** A counted string in the form its language needs for that number. */
export function uiPlural(locale: Locale, key: PluralKey, count: number): string {
	return shellPlural(SHELLS[locale], key, count);
}
