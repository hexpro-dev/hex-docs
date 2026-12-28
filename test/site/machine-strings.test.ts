import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { BANNED_CHARS } from '../../src/contracts/lint.js';
import { LOCALES, SOURCE_LOCALE, type Locale } from '../../src/contracts/locales.js';
import {
	MACHINE_STRINGS,
	machineStrings,
	type MachineStrings,
} from '../../src/site/machine-strings/index.js';
import { pluralCategory, type PluralForms } from '../../src/ui/plural.js';
import { formsOwedBy, MARKS } from '../support/language.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

type Key = Exclude<keyof MachineStrings, 'locale'>;
const KEYS = Object.keys(MACHINE_STRINGS.en).filter((key) => key !== 'locale') as Key[];
const COUNTED: Key[] = ['documentation', 'fullDocumentation'];

const tokensIn = (text: string): string[] =>
	[...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] as string).sort();

/** Every line of every language, with a path that names it in a failure. */
function everyString(): { where: string; locale: Locale; text: string }[] {
	const found: { where: string; locale: Locale; text: string }[] = [];
	for (const locale of LOCALES) {
		const words = MACHINE_STRINGS[locale];
		for (const key of KEYS) {
			const value = words[key];
			if (typeof value === 'string') {
				found.push({ where: `${locale}.${key}`, locale, text: value });
				continue;
			}
			for (const [category, text] of Object.entries(value as PluralForms)) {
				found.push({ where: `${locale}.${key}.${category}`, locale, text: text as string });
			}
		}
	}
	return found;
}

/**
 * Lines a language may write as English does: a separator, a bracket pattern, and names that
 * are not translated (the App Store and MCP).
 */
const ALLOWED_SAME = new Set(['listSeparator', 'makerLegalName', 'appStore', 'mcpName']);

/**
 * Lines that are word for word the English in some languages because those languages write them
 * so, named language by language: `Status: {status}` in German, `Index: {url}` in Dutch and
 * `Licence: {name}, {url}` in Czech. Any other line equal to the English is a line left
 * untranslated.
 */
const SAME_IN: Record<string, readonly Locale[]> = {
	status: ['de', 'nl', 'pl', 'id', 'ms', 'sv', 'nb', 'da'],
	fullIndex: ['de', 'nl', 'sv', 'cs', 'ro'],
	licence: ['cs'],
};

describe('the table', () => {
	test('every language has a set, and every set says which language it is', () => {
		expect(Object.keys(MACHINE_STRINGS).sort()).toEqual([...LOCALES].sort());
		for (const locale of LOCALES) expect(machineStrings(locale).locale).toBe(locale);
	});

	test('every language carries exactly the keys English carries, in both directions', () => {
		for (const locale of LOCALES) {
			expect(Object.keys(MACHINE_STRINGS[locale]).sort(), locale).toEqual(
				Object.keys(MACHINE_STRINGS.en).sort(),
			);
		}
	});

	test('nothing is blank', () => {
		const blank = everyString().filter((entry) => entry.text.trim().length === 0);
		expect(blank).toEqual([]);
		expect(everyString().length).toBe(
			LOCALES.length * (KEYS.length - COUNTED.length) +
				COUNTED.length * LOCALES.reduce((n, locale) => n + formsOwedBy(locale).length, 0),
		);
	});

	test('every translation carries exactly the tokens the English carries', () => {
		for (const locale of LOCALES) {
			for (const key of KEYS) {
				const english = MACHINE_STRINGS.en[key];
				const own = MACHINE_STRINGS[locale][key];
				const englishTokens =
					typeof english === 'string' ? tokensIn(english) : tokensIn(english.other);
				const forms = typeof own === 'string' ? { other: own } : (own as PluralForms);
				for (const [category, text] of Object.entries(forms)) {
					expect({
						where: `${locale}.${key}.${category}`,
						tokens: tokensIn(text as string),
					}).toEqual({ where: `${locale}.${key}.${category}`, tokens: englishTokens });
				}
			}
		}
	});

	test('a counted line has exactly the forms its language needs', () => {
		for (const locale of LOCALES) {
			for (const key of COUNTED) {
				expect({ locale, key, forms: Object.keys(MACHINE_STRINGS[locale][key]).sort() }).toEqual({
					locale,
					key,
					forms: formsOwedBy(locale),
				});
			}
		}
		expect(pluralCategory('ar', 3)).toBe('few');
	});
});

describe('the lines obey the house rules', () => {
	test('no banned character appears in any line, in any language', () => {
		expect(everyString().filter((entry) => BANNED_CHARS.test(entry.text))).toEqual([]);
	});

	test('each language uses its own quotation marks and its own apostrophe, and no others', () => {
		const marks = /["'\u00ab\u00bb\u2018-\u201f\u2039\u203a\u300c-\u300f\u05f3\u05f4]/gu;
		const wrong = everyString().filter((entry) => {
			const { quotes, apostrophe } = MARKS[entry.locale];
			const own = new Set([...quotes.flat(), apostrophe]);
			return (entry.text.match(marks) ?? []).some((mark) => !own.has(mark));
		});
		expect(wrong).toEqual([]);
	});

	test('every digit written into a line is a Western one', () => {
		expect(everyString().filter((entry) => /(?![0-9])\p{Nd}/u.test(entry.text))).toEqual([]);
	});

	test('Urdu is written with Urdu letters, never the Arabic ones that look like them', () => {
		const arabic = everyString().filter(
			(entry) => entry.locale === 'ur' && /[\u064a\u0643\u0647]/.test(entry.text),
		);
		expect(arabic).toEqual([]);
	});

	test('no language is left in English', () => {
		// A copied set passes every structural check above, and so does one English sentence left
		// in a translation. A line may equal the English only where it is a name or a mark
		// (ALLOWED_SAME) or where that language is named as writing it so (SAME_IN).
		const english = new Map(
			everyString()
				.filter((entry) => entry.locale === SOURCE_LOCALE)
				.map((entry) => [entry.where.slice(SOURCE_LOCALE.length + 1), entry.text]),
		);
		for (const locale of LOCALES.filter((entry) => entry !== SOURCE_LOCALE)) {
			const same = everyString()
				.filter((entry) => entry.locale === locale)
				.map((entry) => ({ path: entry.where.slice(locale.length + 1), text: entry.text }))
				.filter((entry) => !ALLOWED_SAME.has(entry.path.split('.')[0] as string))
				.filter((entry) => !SAME_IN[entry.path]?.includes(locale))
				.filter((entry) => english.get(entry.path) === entry.text)
				.map((entry) => entry.path);
			expect(same, locale).toEqual([]);
		}
	});

	test('a right-to-left line opens with its own script or a mark, never with Latin or a token', () => {
		// A line of Arabic, Hebrew or Urdu that begins with a Latin word or a {token} is laid out
		// left to right by a plain-text reader, label and all. makerLegalName and platformMinimum
		// stand inside another line, which sets the direction.
		const inside = new Set(['makerLegalName', 'platformMinimum']);
		const wrong = everyString().filter(
			(entry) =>
				['ar', 'he', 'ur'].includes(entry.locale) &&
				!inside.has(entry.where.split('.')[1] as string) &&
				/^[{A-Za-z]/.test(entry.text),
		);
		expect(wrong.map((entry) => entry.where)).toEqual([]);
	});

	test('q= is written as it is, because it is the query parameter and not a word', () => {
		for (const locale of LOCALES)
			expect(MACHINE_STRINGS[locale].searchNote, locale).toContain('q=');
	});
});

describe('the machine text never reaches a browser', () => {
	/** Every file reachable by relative import from `from`, itself included. */
	function reachable(from: string, seen = new Set<string>()): Set<string> {
		if (seen.has(from)) return seen;
		seen.add(from);
		const source = readFileSync(from, 'utf8');
		for (const match of source.matchAll(/(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)'/g)) {
			const target = resolve(dirname(from), (match[1] as string).replace(/\.js$/, ''));
			for (const candidate of [`${target}.ts`, `${target}.tsx`, join(target, 'index.ts')]) {
				try {
					if (statSync(candidate).isFile()) {
						reachable(candidate, seen);
						break;
					}
				} catch {
					// Not this extension.
				}
			}
		}
		return seen;
	}

	function filesUnder(dir: string): string[] {
		return readdirSync(dir, { recursive: true, encoding: 'utf8' })
			.filter((name) => /\.tsx?$/.test(name))
			.map((name) => join(dir, name));
	}

	test('nothing the renderer, the page shell or the root SEO read imports leads to the machine text', () => {
		const roots = [
			...filesUnder(join(ROOT, 'src/render')),
			...filesUnder(join(ROOT, 'src/ui')),
			join(ROOT, 'src/site/seo.ts'),
		];
		expect(roots.length).toBeGreaterThan(10);
		const reached = new Set<string>();
		for (const root of roots) for (const file of reachable(root)) reached.add(file);
		const machine = [...reached]
			.map((file) => relative(ROOT, file))
			.filter((file) => file.startsWith('src/site/machine'));
		expect(machine).toEqual([]);
	});

	test('the walk can see an import, so a passing run means something', () => {
		const reached = [...reachable(join(ROOT, 'src/site/machine.ts'))].map((file) =>
			relative(ROOT, file),
		);
		expect(reached).toContain('src/site/machine-strings/index.ts');
		expect(reached).toContain('src/site/machine-strings/locales/ja.ts');
	});
});
