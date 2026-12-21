import { describe, expect, test } from 'vitest';

import {
	directionOf,
	isLocale,
	LOCALES,
	matchLocale,
	normaliseLocale,
	requireLocale,
	RTL_LOCALES,
	SOURCE_LOCALE,
	sortLocales,
} from '../../src/contracts/locales.js';

describe('the locale set', () => {
	test('is the thirty the estate can publish, the original seven first', () => {
		// The order is load bearing: a manifest lists its languages in it, so moving one would
		// change the bytes of every bundle that carries it.
		expect([...LOCALES]).toEqual([
			...['en', 'zh', 'ar', 'es', 'ja', 'fr', 'pt-BR'],
			...['de', 'ko', 'zh-Hant', 'it', 'nl', 'pl', 'tr', 'hi', 'id', 'vi', 'th', 'bn', 'ur', 'ms'],
			...['sv', 'nb', 'da', 'fi', 'he', 'cs', 'ro', 'el', 'uk'],
		]);
		expect(new Set(LOCALES).size).toBe(30);
		expect(SOURCE_LOCALE).toBe('en');
		expect([...RTL_LOCALES]).toEqual(['ar', 'ur', 'he']);
	});

	test('every member round-trips through matchLocale as already canonical', () => {
		for (const locale of LOCALES) {
			const match = matchLocale(locale);
			expect(match.ok).toBe(true);
			if (match.ok) {
				expect(match.locale).toBe(locale);
				expect(match.canonical).toBe(true);
			}
		}
	});

	test('directionOf is rtl for Arabic, Urdu and Hebrew and ltr for everything else', () => {
		const rtl = LOCALES.filter((locale) => directionOf(locale) === 'rtl');
		expect([...rtl].sort()).toEqual(['ar', 'he', 'ur']);
		// Held against the script each language is written in, so a language added later cannot
		// be left on the default by nobody having thought about it.
		for (const locale of LOCALES) {
			const { script } = new Intl.Locale(locale).maximize();
			expect(directionOf(locale), locale).toBe(
				script === 'Arab' || script === 'Hebr' ? 'rtl' : 'ltr',
			);
		}
	});
});

describe('normalisation at the boundary', () => {
	test.each([
		['zh-Hans', 'zh', 'the Xcode string catalogue spelling'],
		['zh_Hans', 'zh', 'underscore separator'],
		['ZH-HANS', 'zh', 'case insensitive'],
		['pt_BR', 'pt-BR', 'Xcode and Android resource spelling'],
		['pt-br', 'pt-BR', 'a lower-cased URL segment'],
		['PT-BR', 'pt-BR', 'shouting'],
		['EN', 'en', 'case only'],
		['  fr  ', 'fr', 'surrounding whitespace'],
		['zh_Hant', 'zh-Hant', 'the Xcode string catalogue spelling, with an underscore'],
		['zh-TW', 'zh-Hant', 'Taiwan, which Google Play names instead of the script'],
		['zh-HK', 'zh-Hant', 'Hong Kong, the same one variant'],
		['zh-MO', 'zh-Hant', 'Macau, the same one variant'],
		['zh-Hant-TW', 'zh-Hant', 'script and region together'],
		['iw', 'he', 'what Android still calls Hebrew'],
		['in', 'id', 'what Android still calls Indonesian'],
		['no', 'nb', 'what the App Store calls Bokmål'],
	])('%s becomes %s (%s)', (input, expected) => {
		expect(normaliseLocale(input)).toBe(expected);
		const match = matchLocale(input);
		expect(match.ok && match.canonical).toBe(false);
	});
});

describe('loud rejections', () => {
	test.each([
		['pt-PT', 'wrong-variant', /pt-BR/],
		['pt_PT', 'wrong-variant', /Brazilian/],
		['nn', 'wrong-variant', /Bokmål/],
		['fil', 'unsupported-language', /Filipino/],
	] as const)('%s is refused by name, with the reason', (input, reason, says) => {
		const match = matchLocale(input);
		expect(match.ok).toBe(false);
		if (!match.ok) {
			expect(match.reason).toBe(reason);
			expect(match.message).toMatch(says);
		}
	});

	test.each(['zh-Hant', 'zh_Hant', 'zh-TW', 'zh-Hant-TW', 'zh-HK'])(
		'%s is never folded into the Simplified zh',
		(input) => {
			// The one mistake here that nothing downstream could see: the page would render, the
			// locale would validate, and only a reader would know the characters were wrong.
			expect(normaliseLocale(input)).toBe('zh-Hant');
		},
	);

	test('regional variants we do not publish are not silently aliased', () => {
		// pt-PT folding to pt-BR would be the same undetectable substitution as
		// Traditional Chinese folding to zh. A route may offer the nearest published language;
		// this contract may not decide it silently.
		expect(normaliseLocale('pt-PT')).toBeUndefined();
		expect(normaliseLocale('zh-CN')).toBeUndefined();
	});

	test.each(['', '   ', '!!', 'a', 'this-is-not-a-tag!'])('%p is not a language tag', (input) => {
		const match = matchLocale(input);
		expect(match.ok).toBe(false);
		if (!match.ok) expect(match.reason).toBe('not-a-language-tag');
	});

	test('a well-formed tag for a language we do not publish says so', () => {
		const match = matchLocale('sw');
		expect(match.ok).toBe(false);
		if (!match.ok) expect(match.reason).toBe('unsupported-language');
	});

	test('requireLocale throws with the caller context and the reason', () => {
		expect(() => requireLocale('nn', 'docs/site/content/nn')).toThrowError(
			/docs\/site\/content\/nn: Norwegian Nynorsk/,
		);
		expect(requireLocale('pt_BR', 'x')).toBe('pt-BR');
	});
});

describe('isLocale', () => {
	test('accepts only the canonical spellings', () => {
		expect(isLocale('pt-BR')).toBe(true);
		expect(isLocale('pt-br')).toBe(false);
		expect(isLocale(undefined)).toBe(false);
		expect(isLocale(7)).toBe(false);
	});
});

describe('sortLocales', () => {
	test('puts any collection into tuple order, not alphabetical order', () => {
		// Determinism: a manifest built from a readdir and one built from a config
		// must produce identical bytes, and readdir order is not stable.
		expect(sortLocales(['ja', 'ar', 'en'])).toEqual(['en', 'ar', 'ja']);
		expect(sortLocales(['pt-BR', 'zh'])).toEqual(['zh', 'pt-BR']);
		expect(sortLocales(['uk', 'bn', 'de', 'en'])).toEqual(['en', 'de', 'bn', 'uk']);
	});

	test('de-duplicates and drops nothing that is present', () => {
		expect(sortLocales(['en', 'en', 'fr'])).toEqual(['en', 'fr']);
		expect(sortLocales([...LOCALES].reverse())).toEqual([...LOCALES]);
	});

	test('is stable across repeated calls with different input order', () => {
		const a = sortLocales(['fr', 'en', 'ja']);
		const b = sortLocales(['ja', 'fr', 'en']);
		expect(a).toEqual(b);
	});
});
