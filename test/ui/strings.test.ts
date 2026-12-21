import { describe, expect, test } from 'vitest';

import { CALLOUT_KINDS } from '../../src/contracts/ast.js';
import { BANNED_CHARACTERS, BANNED_CHARS } from '../../src/contracts/lint.js';
import { LOCALES, SOURCE_LOCALE, type Locale } from '../../src/contracts/locales.js';
import { PLURAL_CATEGORIES, pluralCategory } from '../../src/ui/plural.js';
import {
	CALLOUT_LABELS,
	DATE_FORMATS,
	formatDocsDate,
	PLURAL_KEYS,
	PLURAL_STRINGS,
	TOKENLESS_PLURAL_FORMS,
	UI_KEYS,
	UI_STRINGS,
	calloutLabel,
	interpolate,
	shellDate,
	shellStrings,
	uiPlural,
	uiString,
} from '../../src/ui/strings.js';

const tokensIn = (text: string): string[] =>
	[...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] as string).sort();

/** Every string this package ships, with a path that names it in a failure. */
function everyString(): { where: string; text: string }[] {
	const found: { where: string; text: string }[] = [];
	for (const locale of LOCALES) {
		for (const key of UI_KEYS)
			found.push({ where: `${locale}.${key}`, text: UI_STRINGS[locale][key] });
		for (const kind of CALLOUT_KINDS) {
			found.push({ where: `${locale}.callout.${kind}`, text: CALLOUT_LABELS[locale][kind] });
		}
		found.push({ where: `${locale}.language`, text: shellStrings(locale).language });
		found.push({ where: `${locale}.date.pattern`, text: DATE_FORMATS[locale].pattern });
		for (const [index, month] of DATE_FORMATS[locale].months.entries()) {
			found.push({ where: `${locale}.date.month${index + 1}`, text: month });
		}
	}
	for (const key of PLURAL_KEYS) {
		for (const locale of LOCALES) {
			for (const [category, text] of Object.entries(PLURAL_STRINGS[key][locale])) {
				found.push({ where: `${locale}.${key}.${category}`, text: text as string });
			}
		}
	}
	return found;
}

describe('the key set', () => {
	test('every locale carries exactly the same keys, in both directions', () => {
		expect(new Set(UI_KEYS).size).toBe(UI_KEYS.length);
		for (const locale of LOCALES) {
			expect(Object.keys(UI_STRINGS[locale]).sort()).toEqual([...UI_KEYS].sort());
		}
		expect(Object.keys(UI_STRINGS).sort()).toEqual([...LOCALES].sort());
	});

	test('every callout kind is named in every locale, and every set says which locale it is', () => {
		for (const locale of LOCALES) {
			expect(Object.keys(CALLOUT_LABELS[locale]).sort()).toEqual([...CALLOUT_KINDS].sort());
			// A set filed under another language's key would be a whole page of the wrong words.
			expect(shellStrings(locale).locale).toBe(locale);
		}
		expect(Object.keys(CALLOUT_LABELS).sort()).toEqual([...LOCALES].sort());
	});

	test('nothing is blank', () => {
		const blank = everyString().filter((entry) => entry.text.trim().length === 0);
		expect(blank).toEqual([]);
		// A count, because a sweep over an empty list satisfies every assertion above it.
		expect(everyString().length).toBe(
			// The language's own name, the date pattern and its twelve months are the 14.
			LOCALES.length * (UI_KEYS.length + CALLOUT_KINDS.length + 14) +
				PLURAL_KEYS.length * LOCALES.reduce((n, l) => n + formsOwedBy(l).length, 0),
		);
	});
});

function categoriesUsedBy(locale: (typeof LOCALES)[number]): string[] {
	const seen = new Set<string>();
	for (let n = 0; n <= 200; n += 1) seen.add(pluralCategory(locale, n));
	return [...seen];
}

/**
 * The forms a language has to write: what a whole number selects, and `other`, which the
 * type requires. Polish and Ukrainian are where the two differ, because every whole number
 * of theirs lands in one of the first three.
 */
function formsOwedBy(locale: (typeof LOCALES)[number]): string[] {
	return [...new Set([...categoriesUsedBy(locale), 'other'])].sort();
}

describe('interpolation parity', () => {
	test('every translation carries exactly the tokens the English carries', () => {
		// Both directions and by multiplicity, because the failures are different: a
		// dropped token is a sentence missing its subject, and an invented one renders a
		// literal brace on a page in a language nobody here reads.
		let compared = 0;
		for (const locale of LOCALES.filter((entry) => entry !== SOURCE_LOCALE)) {
			for (const key of UI_KEYS) {
				expect({ key, locale, tokens: tokensIn(UI_STRINGS[locale][key]) }).toEqual({
					key,
					locale,
					tokens: tokensIn(UI_STRINGS[SOURCE_LOCALE][key]),
				});
				compared += 1;
			}
		}
		expect(compared).toBe((LOCALES.length - 1) * UI_KEYS.length);
	});

	test('a token with no value survives, so a missing value is visible rather than silent', () => {
		expect(interpolate('Step {number}', {})).toBe('Step {number}');
		expect(interpolate('Step {number}', { number: '3' })).toBe('Step 3');
		expect(interpolate('{a} and {a}', { a: 'x' })).toBe('x and x');
		expect(interpolate('{a} and {b}', { a: 'x' })).toBe('x and {b}');
	});

	test('substitution does not reach into a value, so a value containing a brace is inert', () => {
		// A page title really can contain braces: the corpus has headings that are
		// entirely inline code. A second pass over the result would substitute inside it.
		expect(interpolate('{title} loaded', { title: '{next}' })).toBe('{next} loaded');
	});
});

/**
 * How each language quotes a label inside a sentence, and its apostrophe. Korean has two pairs:
 * single marks for a label, double ones for words somebody typed.
 */
const MARKS: Record<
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

describe('shipped content obeys the house rules', () => {
	test('no banned character appears in any string, in any language', () => {
		// These are product strings on a public website, so the global rule applies to
		// them exactly as it applies to a locale file. The pattern is derived from the
		// code point list rather than written out, so this cannot fall out of step with
		// what the linter refuses.
		const hits = everyString().filter((entry) => BANNED_CHARS.test(entry.text));
		expect(hits).toEqual([]);
		expect(BANNED_CHARACTERS.length).toBeGreaterThan(10);
	});

	test('the sweep can see a banned character, so a passing run means something', () => {
		// The positive control. Every assertion of the form "no string contains X" is
		// satisfied by a broken pattern and by an empty list, and neither of those is
		// distinguishable from a clean table without this.
		const planted = String.fromCodePoint(BANNED_CHARACTERS[1]?.codePoint as number);
		expect(BANNED_CHARS.test(`before ${planted} after`)).toBe(true);
	});

	test('each language uses its own quotation marks and its own apostrophe, and no others', () => {
		// Every mark any of the languages uses, and the two straight ones.
		const marks = /["'\u00ab\u00bb\u2018-\u201f\u2039\u203a\u300c-\u300f\u05f3\u05f4]/gu;
		const wrong = LOCALES.flatMap((locale) => {
			const { quotes, apostrophe } = MARKS[locale];
			const own = new Set([...quotes.flat(), apostrophe]);
			return everyString()
				.filter((entry) => entry.where.startsWith(`${locale}.`))
				.filter((entry) => (entry.text.match(marks) ?? []).some((mark) => !own.has(mark)));
		});
		expect(wrong).toEqual([]);
	});

	test('the message that names a menu item quotes it exactly as the menu writes it', () => {
		// The reader looks for these words on the screen, so a label reworded in one place and
		// not in the other sends them after something that is not there.
		for (const locale of LOCALES) {
			const { viewMarkdown, markdownCopyFailed } = UI_STRINGS[locale];
			const space = locale === 'fr' ? '\u00a0' : '';
			const quoted = MARKS[locale].quotes.map(
				([open, close]) => `${open}${space}${viewMarkdown}${space}${close}`,
			);
			expect(
				quoted.some((label) => markdownCopyFailed.includes(label)),
				`${locale}: ${markdownCopyFailed}`,
			).toBe(true);
		}
	});

	test('no string is left in English, a language nobody chose for that reader', () => {
		// A copied row satisfies every structural check in this file. Words that are the same in
		// both languages exist (a German page has Tags and an Italian one has Markdown), so what
		// is refused is a set that shares more than a handful, not a single match.
		for (const locale of LOCALES.filter((entry) => entry !== SOURCE_LOCALE)) {
			const same = UI_KEYS.filter((key) => UI_STRINGS[locale][key] === UI_STRINGS.en[key]);
			expect(same.length, `${locale}: ${same.join(', ')}`).toBeLessThan(6);
		}
	});

	test('every digit written into a string is a Western one', () => {
		// The counts and the dates are written with these digits, so a native digit typed into a
		// string would put two numbering systems in one sentence.
		const native = everyString().filter((entry) => /(?![0-9])\p{Nd}/u.test(entry.text));
		expect(native).toEqual([]);
	});

	test('Urdu is written with Urdu letters, never the Arabic ones that look like them', () => {
		// U+064A, U+0643 and U+0647 against U+06CC, U+06A9 and U+06C1. A keyboard set to Arabic
		// types the first three, and the word is then not found by a reader who typed the others.
		const arabic = everyString().filter(
			(entry) => entry.where.startsWith('ur.') && /[\u064a\u0643\u0647]/.test(entry.text),
		);
		expect(arabic).toEqual([]);
	});

	test('Traditional Chinese carries no Simplified characters', () => {
		// The characters in the Simplified strings of this package that Traditional writes
		// another way. A table converted by a tool rather than written leaves one of these.
		const simplified =
			/[\u6863\u5bfc\u9875\u7f16\u8f91\u8f7d\u8bfb\u8bd1\u8bed\u5f00\u5173\u95ed\u53d1\u7801\u663e\u8be6\u8bf7\u8bb8\u8fd8]/u;
		expect(simplified.test(UI_STRINGS.zh.editPage)).toBe(true);
		const wrong = everyString().filter(
			(entry) => entry.where.startsWith('zh-Hant.') && simplified.test(entry.text),
		);
		expect(wrong).toEqual([]);
	});
});

describe('plurals', () => {
	test('each locale declares exactly the categories its rules can produce', () => {
		// Derived from `pluralCategory` rather than listed, so the table and the rules
		// cannot disagree. Arabic is the case that makes this worth doing: six forms,
		// turning on the value modulo one hundred.
		for (const key of PLURAL_KEYS) {
			for (const locale of LOCALES) {
				expect({
					key,
					locale,
					categories: Object.keys(PLURAL_STRINGS[key][locale]).sort(),
				}).toEqual({ key, locale, categories: formsOwedBy(locale) });
			}
		}
		expect(categoriesUsedBy('ar').length).toBe(6);
		expect(categoriesUsedBy('ja')).toEqual(['other']);
	});

	test('every form carries the count once, except the forms that declare they do not', () => {
		const declared = new Set(
			TOKENLESS_PLURAL_FORMS.map((entry) => `${entry.locale}.${entry.category}`),
		);
		const without: string[] = [];
		for (const key of PLURAL_KEYS) {
			for (const locale of LOCALES) {
				for (const [category, text] of Object.entries(PLURAL_STRINGS[key][locale])) {
					const count = tokensIn(text as string).filter((token) => token === 'count').length;
					if (count === 1) continue;
					expect(count).toBe(0);
					without.push(`${locale}.${category}`);
				}
			}
		}
		// Both directions. A declared exemption whose form has quietly regained the token
		// is an exemption nobody decided on, which is the shape this repository refuses
		// everywhere else.
		expect([...new Set(without)].sort()).toEqual([...declared].sort());
		for (const entry of TOKENLESS_PLURAL_FORMS) {
			expect(entry.why.length).toBeGreaterThan(30);
		}
	});

	test('Arabic really changes form across its six ranges', () => {
		const forms = [0, 1, 2, 3, 11, 100].map((n) => uiPlural('ar', 'resultCount', n));
		// Six distinct strings from six numbers. Three of the six share a noun form and
		// are separated only by the numeral the interpolation supplies, which is why this
		// asserts the rendered strings rather than the categories: a table that collapsed
		// two forms would still declare six categories.
		expect(new Set(forms).size).toBe(6);
		expect(uiPlural('ar', 'resultCount', 2)).not.toContain('2');
	});

	test('French and Portuguese put zero in the singular, which English does not', () => {
		expect(pluralCategory('fr', 0)).toBe('one');
		expect(pluralCategory('pt-BR', 0)).toBe('one');
		expect(pluralCategory('en', 0)).toBe('other');
		expect(uiPlural('en', 'resultCount', 0)).toBe('0 results');
	});

	test('a non-integer is refused rather than guessed at', () => {
		expect(() => pluralCategory('en', 1.5)).toThrow(/not an integer/);
	});

	test('every category the module declares is one a language actually uses', () => {
		const used = new Set(LOCALES.flatMap(categoriesUsedBy));
		expect([...used].sort()).toEqual([...PLURAL_CATEGORIES].sort());
	});
});

describe('the accessors', () => {
	test('read the active language and interpolate', () => {
		expect(uiString('ja', 'previous')).toBe('前へ');
		expect(uiString('en', 'stepLabel', { number: '2' })).toBe('Step 2');
		expect(calloutLabel('fr', 'warning')).toBe('Avertissement');
	});

	test('every language names itself, in its own words', () => {
		// The one language the shell ever names is the reader's own: a Japanese reader is told
		// the page is not in 日本語, not that it is not in Japanese.
		expect(shellStrings('ja').language).toBe('日本語');
		const names = LOCALES.map((locale) => shellStrings(locale).language);
		expect(new Set(names).size).toBe(LOCALES.length);
		// In the form the sentence asks for, which is why this is not a list of names: Czech
		// says a page was not translated "do češtiny", from čeština.
		expect(shellStrings('cs').language).toBe('češtiny');
	});

	test('the page list is named as a list where the word for page has no plural', () => {
		// Chinese and Japanese do not mark number, so the bare word for page, beside the bar's
		// label for this page's contents, reads as a second control about this page rather than
		// the list of pages. Held by containment in those two languages only: the others mark the
		// plural, and in four of them the pager's label contains the same word, so a check over
		// them would pass or fail on capitalisation alone.
		for (const locale of ['zh', 'ja'] as const) {
			const { pages, tocLabel, pagerLabel } = UI_STRINGS[locale];
			expect({
				locale,
				inToc: tocLabel.includes(pages),
				inPager: pagerLabel.includes(pages),
			}).toEqual({ locale, inToc: false, inPager: false });
		}
	});

	test("the notice reads as a whole sentence in the reader's own language", () => {
		expect(uiString('ja', 'noticeFallback', { language: shellStrings('ja').language })).toBe(
			'このページはまだ日本語に翻訳されていません。',
		);
	});
});

describe('dates', () => {
	test('every language has a pattern with a day, a year and a month, and twelve month names', () => {
		for (const locale of LOCALES) {
			const { pattern, months } = DATE_FORMATS[locale];
			expect({ locale, day: pattern.includes('{day}'), year: pattern.includes('{year}') }).toEqual({
				locale,
				day: true,
				year: true,
			});
			expect(/\{month\}|\{monthNumber\}/.test(pattern)).toBe(true);
			expect(pattern.replace(/\{(day|month|monthNumber|year)\}/g, '')).not.toMatch(/[{}]/);
			expect(months.length).toBe(12);
			expect(months.every((month) => month.trim() !== '')).toBe(true);
		}
	});

	test('a stored timestamp is written from its UTC date, with no leading zeros, by the table', () => {
		expect(formatDocsDate('en', '2026-09-06T23:59:59Z')).toBe('6 September 2026');
		expect(formatDocsDate('en', '2026-01-05')).toBe('5 January 2026');
		expect(formatDocsDate('en', '2026-12-31T00:00:00Z')).toBe('31 December 2026');
	});

	test('the first of the month is an ordinal where the language writes it as one', () => {
		expect(formatDocsDate('fr', '2026-06-01')).toBe('1er juin 2026');
		expect(formatDocsDate('pt-BR', '2026-06-01')).toBe('1º de junho de 2026');
		expect(formatDocsDate('es', '2026-06-01')).toBe('1 de junio de 2026');
		// Only the first: no other day that has a 1 in it.
		expect(formatDocsDate('fr', '2026-06-11')).toBe('11 juin 2026');
		expect(formatDocsDate('pt-BR', '2026-06-21')).toBe('21 de junho de 2026');
	});

	test('a pattern may write the month as a number instead of a name', () => {
		const shell = shellStrings('ja');
		const date = { ...shell.date, pattern: '{year}年{monthNumber}月{day}日' };
		expect(shellDate({ ...shell, date }, '2026-03-05T00:00:00Z')).toBe('2026年3月5日');
	});
});
