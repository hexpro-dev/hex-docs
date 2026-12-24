/**
 * When a translation is current, and what it is told when it is not.
 *
 * The dates are covered by the corpus, which replays a history with a revised English page
 * in it. What is here is the note a translation carries when somebody compared it with a
 * changed source and left it alone, and the ways that note stops being true: the source
 * changes again, the translation is edited and the note is not, or the note names something
 * else. Each of those has to come back stale, because a note that outlives its comparison
 * hides exactly what it was written to record.
 */

import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { materialiseCorpus } from '../../../fixtures/index.js';
import type { Finding } from '../../../src/contracts/diagnostics.js';
import { buildBundle } from '../../src/compile/build.js';
import { freshnessOf, staleFinding, type LastChange } from '../../src/compile/freshness.js';
import { readRepository } from '../../src/compile/git.js';

const SOURCE: LastChange = {
	commit: '2ac28ff09438d705535ba5ecc3175cbfa8f45ba6',
	at: '2026-03-01T00:00:00Z',
};
const BEFORE: LastChange = { commit: 'b'.repeat(40), at: '2026-01-01T00:00:00Z' };
const AFTER: LastChange = { commit: 'c'.repeat(40), at: '2026-06-01T00:00:00Z' };
const REASON = 'The English only moved a comma.';

describe('freshnessOf', () => {
	test('without a note the committer dates decide', () => {
		expect(freshnessOf({}, BEFORE, SOURCE)).toBe('stale');
		expect(freshnessOf({}, SOURCE, SOURCE)).toBe('current');
		expect(freshnessOf({}, AFTER, SOURCE)).toBe('current');
	});

	test('a note that names the last change to the source holds, whole or abbreviated', () => {
		for (const comparedWith of [SOURCE.commit, SOURCE.commit.slice(0, 12)]) {
			expect(freshnessOf({ comparedWith, unchangedBecause: REASON }, BEFORE, SOURCE)).toBe(
				'current',
			);
		}
	});

	test('a note that names an older change is stale even when the translation is newer', () => {
		// The dates alone say current here, because some later commit touched the file.
		const front = { comparedWith: BEFORE.commit, unchangedBecause: REASON };
		expect(freshnessOf(front, AFTER, SOURCE)).toBe('stale');
	});

	test.each([
		['no reason', { comparedWith: SOURCE.commit }],
		['an empty reason', { comparedWith: SOURCE.commit, unchangedBecause: '  ' }],
		['an empty commit', { comparedWith: '', unchangedBecause: REASON }],
		['a prefix too short to name one', { comparedWith: '2ac28ff', unchangedBecause: REASON }],
		['a value that is not text', { comparedWith: true, unchangedBecause: REASON }],
	])('a note with %s does not count', (_name, front) => {
		expect(freshnessOf(front, AFTER, SOURCE)).toBe('stale');
	});

	test('a file git has never seen is not graded, with or without a note', () => {
		const front = { comparedWith: BEFORE.commit, unchangedBecause: REASON };
		expect(freshnessOf(front, undefined, SOURCE)).toBe('current');
		expect(freshnessOf(front, BEFORE, undefined)).toBe('current');
	});
});

describe('staleFinding', () => {
	const ways: [string, Record<string, unknown>, RegExp][] = [
		['no note', {}, /is older than its source/],
		[
			'an outdated note',
			{ comparedWith: 'bbbbbbbbbbbb', unchangedBecause: REASON },
			/bbbbbbbbbbbb/,
		],
		['a note with no reason', { comparedWith: '2ac28ff09438' }, /gives no reason/],
	];

	test.each(ways)('with %s it names the commit to write', (_name, front, message) => {
		const found = staleFinding('The ar translation of "x"', front, SOURCE);
		expect(found.message).toMatch(message);
		expect(found.remediation).toContain('2ac28ff09438');
		expect(found.remediation).toContain('unchangedBecause');
	});
});

// ---------------------------------------------------------------------------
// The whole way through a build
// ---------------------------------------------------------------------------

const PAGE = 'guide/first-tag';
const ENGLISH = `docs/site/content/en/${PAGE}.md`;
const ARABIC = `docs/site/content/ar/${PAGE}.md`;

let root: string;
let template: string;
let copies = 0;

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'hexdocs-freshness-'));
	template = materialiseCorpus(join(root, 'template')).root;
}, 60_000);

afterAll(() => {
	rmSync(root, { recursive: true, force: true });
});

function corpus(): string {
	copies += 1;
	const target = join(root, `copy-${copies}`);
	cpSync(template, target, { recursive: true, dereference: false, verbatimSymlinks: true });
	return target;
}

function edit(repo: string, path: string, change: (text: string) => string): void {
	const before = readFileSync(join(repo, path), 'utf8');
	const after = change(before);
	if (after === before) throw new Error(`Nothing changed in ${path}, so this proves nothing.`);
	writeFileSync(join(repo, path), after);
}

function commit(repo: string, at: string): void {
	const identity = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com'];
	const env = { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at };
	for (const args of [
		['add', '-A'],
		['commit', '-q', '--no-verify', '-m', 'change a page'],
	]) {
		execFileSync('git', [...identity, '-c', 'commit.gpgsign=false', ...args], { cwd: repo, env });
	}
}

/** The commit a finding would tell somebody to name. */
function lastEnglish(repo: string): string {
	const sha = readRepository(repo)?.commits.get(ENGLISH);
	if (sha === undefined) throw new Error(`git has no commit for ${ENGLISH}.`);
	return sha.slice(0, 12);
}

const note =
	(sha: string, reason = REASON) =>
	(text: string) =>
		text.replace(/^---\n/, `---\ncomparedWith: "${sha}"\nunchangedBecause: ${reason}\n`);

function outcome(repo: string): {
	state: string | undefined;
	stale: Finding[];
	invalid: Finding[];
} {
	const result = buildBundle(repo, { generator: '@hex-pro/docs-kit@0.1.0' });
	const about = (rule: string): Finding[] =>
		result.lint.all.filter(
			(finding) =>
				finding.rule === rule &&
				'file' in finding.location &&
				finding.location.file.endsWith(`/${PAGE}.md`) &&
				finding.locale !== null &&
				['ar', 'en'].includes(finding.locale),
		);
	return {
		state: result.manifest.pages[PAGE]?.locales.ar?.state,
		stale: about('translation-stale'),
		invalid: about('front-matter-invalid'),
	};
}

describe('a page compared with a changed source', () => {
	test('is stale before the note, and the finding names the commit that makes it current', () => {
		const repo = corpus();
		const before = outcome(repo);
		expect(before.state).toBe('stale');
		expect(before.stale).toHaveLength(1);
		expect(before.stale[0]?.remediation).toContain(`comparedWith: "${lastEnglish(repo)}"`);

		edit(repo, ARABIC, note(lastEnglish(repo)));
		const uncommitted = outcome(repo);
		// Not committed yet, so its date is still the old one and only the note can say this.
		expect(uncommitted).toEqual({ state: 'current', stale: [], invalid: [] });

		commit(repo, '2026-07-01T00:00:00Z');
		expect(outcome(repo)).toEqual({ state: 'current', stale: [], invalid: [] });
	}, 60_000);

	test('goes stale when the source changes again, and an edit to the translation does not hide it', () => {
		const repo = corpus();
		const compared = lastEnglish(repo);
		edit(repo, ARABIC, note(compared));
		commit(repo, '2026-07-01T00:00:00Z');
		edit(repo, ENGLISH, (text) => `${text}\nOne more sentence.\n`);
		commit(repo, '2026-07-02T00:00:00Z');

		const changed = outcome(repo);
		expect(changed.state).toBe('stale');
		expect(changed.stale[0]?.message).toContain(compared);
		expect(changed.stale[0]?.message).toContain(lastEnglish(repo));
		expect(lastEnglish(repo)).not.toBe(compared);

		edit(repo, ARABIC, (text) => text.replace(REASON, 'The English only moved one comma.'));
		commit(repo, '2026-07-03T00:00:00Z');
		expect(outcome(repo).state).toBe('stale');

		// Retranslated: both lines go, and the dates decide again.
		edit(repo, ARABIC, (text) => text.replace(/comparedWith:.*\nunchangedBecause:.*\n/, ''));
		commit(repo, '2026-07-04T00:00:00Z');
		expect(outcome(repo)).toEqual({ state: 'current', stale: [], invalid: [] });
	}, 60_000);

	test('a note on the source page, and a reason with no commit, are both reported', () => {
		const repo = corpus();
		edit(repo, ENGLISH, note('2ac28ff09438'));
		edit(repo, ARABIC, (text) => text.replace(/^---\n/, `---\nunchangedBecause: ${REASON}\n`));
		commit(repo, '2026-07-01T00:00:00Z');

		const { invalid } = outcome(repo);
		expect(
			invalid.map((finding) => [finding.locale, finding.message.split(':')[0]]).sort(),
		).toEqual([
			['ar', 'unchangedBecause'],
			['en', 'comparedWith'],
		]);
	}, 60_000);
});
