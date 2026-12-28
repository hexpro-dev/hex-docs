/**
 * What the string tests know about each language that no table in the package states: how it
 * quotes a label and writes an apostrophe, and which plural forms its rules make it write.
 * Shared by `test/ui/strings.test.ts` and `test/site/machine-strings.test.ts`, so the page
 * shell's words and the machine text's are held to the same marks.
 */

import { LOCALES, type Locale } from '../../src/contracts/locales.js';
import { pluralCategory } from '../../src/ui/plural.js';

/**
 * How each language quotes a label inside a sentence, and its apostrophe. Korean has two pairs:
 * single marks for a label, double ones for words somebody typed.
 */
export const MARKS: Record<
	Locale,
	{ quotes: readonly (readonly [string, string])[]; apostrophe: string }
> = {
	en: { quotes: [['“', '”']], apostrophe: "'" },
	zh: { quotes: [['“', '”']], apostrophe: '’' },
	ar: { quotes: [['«', '»']], apostrophe: '’' },
	es: { quotes: [['«', '»']], apostrophe: '’' },
	ja: { quotes: [['「', '」']], apostrophe: '’' },
	fr: { quotes: [['«', '»']], apostrophe: "'" },
	'pt-BR': { quotes: [['“', '”']], apostrophe: '’' },
	de: { quotes: [['„', '“']], apostrophe: '’' },
	ko: {
		quotes: [
			['‘', '’'],
			['“', '”'],
		],
		apostrophe: '’',
	},
	'zh-Hant': { quotes: [['「', '」']], apostrophe: '’' },
	it: { quotes: [['“', '”']], apostrophe: '’' },
	nl: { quotes: [['‘', '’']], apostrophe: '’' },
	pl: { quotes: [['„', '”']], apostrophe: '’' },
	tr: { quotes: [['“', '”']], apostrophe: "'" },
	hi: { quotes: [['“', '”']], apostrophe: '’' },
	id: { quotes: [['“', '”']], apostrophe: '’' },
	vi: { quotes: [['“', '”']], apostrophe: '’' },
	th: { quotes: [['“', '”']], apostrophe: '’' },
	bn: { quotes: [['“', '”']], apostrophe: '’' },
	ur: { quotes: [['”', '“']], apostrophe: '’' },
	ms: { quotes: [['“', '”']], apostrophe: '’' },
	sv: { quotes: [['”', '”']], apostrophe: '’' },
	nb: { quotes: [['«', '»']], apostrophe: '’' },
	da: { quotes: [['“', '”']], apostrophe: '’' },
	fi: { quotes: [['”', '”']], apostrophe: '’' },
	he: { quotes: [['״', '״']], apostrophe: '׳' },
	cs: { quotes: [['„', '“']], apostrophe: '’' },
	ro: { quotes: [['„', '”']], apostrophe: '’' },
	el: { quotes: [['«', '»']], apostrophe: '’' },
	uk: { quotes: [['«', '»']], apostrophe: '’' },
};

export function categoriesUsedBy(locale: (typeof LOCALES)[number]): string[] {
	const seen = new Set<string>();
	for (let n = 0; n <= 200; n += 1) seen.add(pluralCategory(locale, n));
	return [...seen];
}

/**
 * The forms a language has to write: what a whole number selects, and `other`, which the
 * type requires. Polish and Ukrainian are where the two differ, because every whole number
 * of theirs lands in one of the first three.
 */
export function formsOwedBy(locale: (typeof LOCALES)[number]): string[] {
	return [...new Set([...categoriesUsedBy(locale), 'other'])].sort();
}
