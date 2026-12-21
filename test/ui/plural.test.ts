/**
 * The hand-written plural rules against the runtime's own.
 *
 * `plural.ts` says why the package does not ask `Intl.PluralRules` when it renders: a server
 * and a browser with two ICU versions could answer differently. That is a reason not to
 * depend on it at runtime, and no reason not to check the table against it here, where a
 * disagreement is a failing test rather than a sentence that changes as a page hydrates.
 */

import { describe, expect, test } from 'vitest';

import { LOCALES } from '../../src/contracts/locales.js';
import { pluralCategory } from '../../src/ui/plural.js';

describe('the plural rules', () => {
	test.each(LOCALES)('%s agrees with CLDR for every whole number to a thousand', (locale) => {
		const rules = new Intl.PluralRules(locale);
		// A locale this Node has no data for resolves to its default and would agree with
		// English, which is a pass over nothing.
		expect(rules.resolvedOptions().locale.split('-')[0]).toBe(locale.split('-')[0]);
		const wrong: string[] = [];
		for (let n = 0; n <= 1000; n += 1) {
			const expected = rules.select(n);
			if (pluralCategory(locale, n) !== expected) wrong.push(`${n} is ${expected}`);
		}
		expect(wrong).toEqual([]);
	});

	test('the numbers that separate the Slavic languages from each other', () => {
		expect([1, 2, 5, 12, 21, 22].map((n) => pluralCategory('pl', n))).toEqual([
			...['one', 'few', 'many', 'many', 'many', 'few'],
		]);
		expect([1, 2, 5, 12, 21, 22].map((n) => pluralCategory('uk', n))).toEqual([
			...['one', 'few', 'many', 'many', 'one', 'few'],
		]);
		expect([1, 2, 5, 12, 21, 22].map((n) => pluralCategory('cs', n))).toEqual([
			...['one', 'few', 'other', 'other', 'other', 'other'],
		]);
	});

	test('Romanian starts again after each hundred, and Hebrew has a dual', () => {
		expect([0, 1, 19, 20, 100, 101, 119, 120].map((n) => pluralCategory('ro', n))).toEqual([
			...['few', 'one', 'few', 'other', 'other', 'few', 'few', 'other'],
		]);
		expect([1, 2, 3].map((n) => pluralCategory('he', n))).toEqual(['one', 'two', 'other']);
	});
});
