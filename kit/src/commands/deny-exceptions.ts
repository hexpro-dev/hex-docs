/**
 * The deny list's exceptions, as rows of a report.
 *
 * Rows and not findings, because of what can happen to a finding. `--locale` and
 * `--severity` filter it, the limit cuts it, and as a note it would sort last and be the
 * first to go. An exception is the one thing in a report that says "this was not checked",
 * so it is there on every run, whatever the run was asked for.
 */

import type { CheckRow } from '../../../src/contracts/diagnostics.js';
import type { Locale } from '../../../src/contracts/locales.js';
import type { DenyList } from '../../../src/contracts/project.js';
import type { ExceptedUse } from '../compile/lint/prose.js';

/** One row for each excepted name in each language, used or not. */
export function denyExceptionRows(
	denyList: DenyList | null,
	published: readonly Locale[],
	uses: readonly ExceptedUse[],
): CheckRow[] {
	return (denyList?.strings ?? []).flatMap((entry) =>
		typeof entry === 'string'
			? []
			: entry.exceptLocales
					.filter((locale) => published.includes(locale))
					.map((locale): CheckRow => {
						const places = uses
							.filter((use) => use.entry === entry && use.locale === locale)
							.flatMap((use) => use.places);
						const files = new Set(places.map((place) => place.replace(/(:\d+){2}$/, '')));
						return {
							id: `no-competitor-name/${locale}`,
							// Deliberately not applied, with the reason, which is what the state means.
							status: 'skipped',
							examined: places.length,
							unit: 'uses of an excepted name',
							findings: [],
							note:
								`"${entry.string}" is allowed in ${locale}: ${entry.why} ` +
								(places.length === 0
									? 'It is on no page there, so the exception can go.'
									: `It stands in ${places.length} place(s) in ${files.size} file(s), and nothing here can tell the word from the product, so somebody has to read them: grep -rniF ${JSON.stringify(entry.string)} docs/site/*/${locale}`),
						};
					}),
	);
}
