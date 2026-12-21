/**
 * The claim `READABLE_TOKENISER_VERSIONS` rests on.
 *
 * The runtime queries an index built by tokeniser 2 with tokeniser 3, which is right only if
 * the two agree on everything a version 2 index can hold: the seven languages that existed
 * when it was built. `search.ts` says they do. The failure if they did not is a search that
 * returns nothing for some words, with no error, on pages already published, so the claim is
 * held here over the whole fixture corpus in all of its languages.
 *
 * Version 2 is written out below as it was, folding table included. It is a record of what
 * built those indexes and is never edited; the day version 2 leaves the list, delete this
 * file with it.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { FIXTURE_LOCALES, SITE_ROOT, TOKENISER_INPUTS } from '../../fixtures/index.js';
import { READABLE_TOKENISER_VERSIONS, TOKENISER_VERSION } from '../../src/contracts/search.js';
import { countWords, tokenise } from '../../src/search/tokenise.js';

const V2_CJK = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}]/u;
const V2_WORD = /[\p{L}\p{N}_]/u;
const V2_REMOVED = /[\u0640\u064b-\u0652\u0670]/gu;
const V2_MAPPED: Readonly<Record<string, string>> = {
	'\u0623': '\u0627',
	'\u0625': '\u0627',
	'\u0622': '\u0627',
	'\u0671': '\u0627',
	'\u0649': '\u064a',
	'\u0629': '\u0647',
};

const foldV2 = (text: string): string =>
	text
		.replace(V2_REMOVED, '')
		.replace(/[\u0622\u0623\u0625\u0629\u0649\u0671]/gu, (one) => V2_MAPPED[one] as string);

/** Tokeniser 2: the terms it cut, and the words it counted. */
function versionTwo(text: string): { terms: string[]; words: number } {
	const terms: string[] = [];
	let words = 0;
	let run: string[] = [];
	let kind = 'separator';
	const flush = (): void => {
		if (run.length === 0) return;
		if (kind !== 'cjk') terms.push(foldV2(run.join('').toLowerCase()));
		else if (run.length === 1) terms.push(run[0] as string);
		else for (let i = 0; i + 1 < run.length; i += 1) terms.push(`${run[i]}${run[i + 1]}`);
		run = [];
	};
	for (const character of foldV2(text.normalize('NFKC'))) {
		const word = V2_WORD.test(character);
		const next = !word ? 'separator' : V2_CJK.test(character) ? 'cjk' : 'word';
		if (next === 'cjk' || (next === 'word' && kind !== 'word')) words += 1;
		if (next !== kind) {
			flush();
			kind = next;
		}
		if (word) run.push(character);
	}
	flush();
	return { terms, words };
}

function markdownUnder(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return markdownUnder(path);
		return entry.name.endsWith('.md') ? [path] : [];
	});
}

describe('an index built by tokeniser 2', () => {
	test('is one this runtime reads, beside its own', () => {
		expect([...READABLE_TOKENISER_VERSIONS]).toEqual([2, 3]);
		expect(READABLE_TOKENISER_VERSIONS.at(-1)).toBe(TOKENISER_VERSION);
	});

	test.each([...FIXTURE_LOCALES])('holds the terms this tokeniser cuts, in %s', (locale) => {
		let compared = 0;
		for (const tree of ['content', 'snippets']) {
			for (const file of markdownUnder(join(SITE_ROOT, tree, locale))) {
				const text = readFileSync(file, 'utf8');
				const before = versionTwo(text);
				expect(tokenise(text), file).toEqual(before.terms);
				expect(countWords(text), file).toBe(before.words);
				compared += before.terms.length;
			}
		}
		expect(compared).toBeGreaterThan(200);
	});

	test('could never have held these, which is why the number moved', () => {
		// The positive control: a frozen copy that had drifted into the current tokeniser would
		// agree about everything, these included.
		for (const locale of ['hi', 'bn', 'th', 'ko'] as const) {
			const text = TOKENISER_INPUTS.find((entry) => entry.locale === locale)?.text as string;
			expect(tokenise(text), locale).not.toEqual(versionTwo(text).terms);
		}
	});
});
