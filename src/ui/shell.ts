/**
 * One language's words for the shell, and the functions that read them.
 *
 * There is no language in this file, and that is its job. `strings.ts` holds all thirty and
 * is for the server and the toolchain; the renderer is given one set, in the page data, and
 * imports only this. With seven languages the whole table went to every browser and nobody
 * noticed. With thirty it would be most of the package's script, sent to a reader who needs
 * one row of it. `test/render/entrypoints.test.ts` fails if the renderer reaches the tables.
 *
 * ## The shape is total, so there is no fallback layer
 *
 * Every field is required for every language, which makes a missing string a typecheck
 * failure rather than a runtime hole, so the "active language, then English, then nothing"
 * resolution every i18n library ships has nothing to resolve. A string that reached English
 * on a Japanese page would be a bug nobody here could see; a string that cannot exist is not
 * a bug at all.
 *
 * ## Interpolation
 *
 * `{name}`, substituted by `interpolate`, which is the spelling `hex-web`'s own `i18n.tsx`
 * uses so a translator moving between the two behaves identically. An unknown token is
 * left verbatim rather than deleted, because a visible `{tolal}` in one language is a bug
 * report and a silently empty sentence is not.
 */

import type { CalloutKind, StatusValue } from '../contracts/ast.js';
import type { Locale } from '../contracts/locales.js';
import { pluralForm, type PluralForms } from './plural.js';

export const UI_KEYS = [
	'skipToContent',
	'treeLabel',
	'tocLabel',
	'breadcrumbLabel',
	'pagerLabel',
	'pages',
	'previous',
	'next',
	'editPage',
	'pageLoaded',
	'versionPinned',
	'versionLatest',
	'noticeStale',
	'noticeFallback',
	'noticeReadEnglish',
	'searchOpen',
	'searchPlaceholder',
	'searchClose',
	'searchNoResults',
	'searchLoading',
	'searchFailed',
	'searchHint',
	'searchOtherAudienceUser',
	'searchOtherAudienceDeveloper',
	'searchEnglishInstead',
	'copyCode',
	'moreShow',
	'copyMarkdown',
	'copied',
	'codeRegion',
	'codeRegionNamed',
	'tableRegion',
	'expandGroup',
	'collapseGroup',
	'externalLink',
	'stepLabel',
	'taskDone',
	'taskTodo',
	'notFoundTitle',
	'notFoundBody',
	'unsupportedTitle',
	'unsupportedBody',
	'byline',
	'lastUpdated',
	'pageMenu',
	'viewMarkdown',
	'openInChatGpt',
	'openInClaude',
	'askAboutPage',
	'markdownCopied',
	'markdownCopyFailed',
	'licensedUnder',
] as const;

export type UiKey = (typeof UI_KEYS)[number];

export const PLURAL_KEYS = ['readingTime', 'resultCount'] as const;

export type PluralKey = (typeof PLURAL_KEYS)[number];

/**
 * How a date is written in each language: a pattern and the twelve month names.
 *
 * A table for the reason the language names and the plural rules are tables. `Intl` answers
 * from whatever ICU the runtime was built with, so a server on one Node and a browser on another
 * can write the same date two ways, which is a hydration mismatch on text the reader sees, and
 * the ISO date the shell printed before this existed is unambiguous and reads as a database
 * field in every language. The pattern carries `{day}`, `{year}` and either `{month}`, the name,
 * or `{monthNumber}`, for a language that writes the month as a number with its own counter, as
 * Chinese and Japanese do. Days and months are written without a leading zero.
 */
export interface DateFormat {
	pattern: string;
	months: readonly string[];
	/** The first of the month, in a language that writes it as an ordinal: 1er juin, 1º de junho. */
	firstDay?: string;
}

/** Everything the shell says, in one language. Plain JSON: it crosses the SSR boundary. */
export interface ShellStrings {
	locale: Locale;
	ui: Record<UiKey, string>;
	/** The default heading for a callout whose author supplied none. */
	callouts: Record<CalloutKind, string>;
	status: Record<StatusValue, string>;
	plurals: Record<PluralKey, PluralForms>;
	/**
	 * This language's own name, as `noticeFallback` needs it in place of `{language}`.
	 *
	 * That notice is the only sentence that names a language, and it names the reader's own,
	 * so this is one string and not a table of thirty by thirty. It is written for that
	 * sentence, in whatever case the grammar asks for, which a list of names could not be.
	 */
	language: string;
	date: DateFormat;
}

/**
 * `{name}` substitution.
 *
 * A token with no value is left as it was written. Deleting it would turn a missing value
 * into a sentence that reads correctly and says something false, which is the failure mode
 * that survives review; a visible brace does not.
 */
export function interpolate(
	template: string,
	values: Readonly<Record<string, string>> = {},
): string {
	return template.replace(/\{(\w+)\}/g, (match, name: string) =>
		Object.prototype.hasOwnProperty.call(values, name) ? (values[name] as string) : match,
	);
}

/** One interface string, interpolated. */
export function shellText(
	shell: ShellStrings,
	key: UiKey,
	values?: Readonly<Record<string, string>>,
): string {
	return interpolate(shell.ui[key], values);
}

/** A counted string in the form its language needs for that number. */
export function shellPlural(shell: ShellStrings, key: PluralKey, count: number): string {
	return interpolate(pluralForm(shell.locale, shell.plurals[key], count), {
		count: String(count),
	});
}

/**
 * A stored timestamp or date, written the way the reader's language writes a date.
 *
 * Reads the first ten characters, so `2026-09-16T20:35:03Z` and `2026-09-16` give the same
 * answer, and the date is the UTC one the bundle stores rather than the reader's local day,
 * which is what keeps the server's text and the browser's identical.
 */
export function shellDate(shell: ShellStrings, timestamp: string): string {
	const [year, month, day] = timestamp.slice(0, 10).split('-').map(Number) as [
		number,
		number,
		number,
	];
	const format = shell.date;
	return interpolate(format.pattern, {
		day: day === 1 ? (format.firstDay ?? '1') : String(day),
		month: format.months[month - 1] as string,
		monthNumber: String(month),
		year: String(year),
	});
}
