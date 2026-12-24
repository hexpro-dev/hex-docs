/**
 * When a translation is current, and what it is told when it is not.
 *
 * The dates are covered by the corpus, which replays a history with a revised English page
 * in it. What is here is the note a translation carries when somebody compared it with a
 * changed source and left it alone, and the ways that note stops being true: the source
 * changes again, the translation is edited and the note is not, or the note names something
 * else. Each of those has to come back stale, because a note that outlives its comparison
 * hides exactly what it was written to record.
 *
 * The other half is what must not disturb it. A squash, a move and a merge all change which
 * commit last touched the source, and none of them changes a word of it.
 */

import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { materialiseCorpus } from '../../../fixtures/index.js';
import type { Finding } from '../../../src/contracts/diagnostics.js';
import { buildBundle, type BuildResult } from '../../src/compile/build.js';
import {
	PRINTED_ID,
	freshnessOf,
	misplacedNote,
	sourceId,
	staleFinding,
} from '../../src/compile/freshness.js';
import { readFrontMatter } from '../../src/compile/frontmatter.js';
import { gunzipMember } from '../../src/compile/serialise.js';

const GENERATOR = '@hex-pro/docs-kit@0.1.0';
const REASON = 'The English only moved a comma.';

const TEXT = '---\ntitle: A page\n---\n\nSome words.\n';
const ID = sourceId(TEXT);
const OTHER = 'b'.repeat(PRINTED_ID);

const OLDER = { own: '2026-01-01T00:00:00Z', source: '2026-03-01T00:00:00Z' };
const NEWER = { own: '2026-06-01T00:00:00Z', source: '2026-03-01T00:00:00Z' };

/** Front matter as the compiler reads it, so a value it refuses is refused here too. */
const front = (...lines: string[]) =>
	readFrontMatter(['---', 'title: x', ...lines, '---', '', 'Words.', ''].join('\n'), 'x.md');

describe('sourceId', () => {
	test('is the id git gives the same text, in any script', () => {
		for (const text of [TEXT, '', 'タグの読み取り ✓\n', 'one\r\ntwo\r\n']) {
			const git = execFileSync('git', ['hash-object', '--stdin'], { input: text });
			expect(sourceId(text)).toBe(git.toString().trim());
		}
	});

	test('is printed longer than the twelve digits a deny list takes for an account number', () => {
		expect(PRINTED_ID).toBeGreaterThan(12);
	});
});

describe('freshnessOf', () => {
	test('without a note the committer dates decide', () => {
		expect(freshnessOf(front(), TEXT, OLDER)).toBe('stale');
		expect(freshnessOf(front(), TEXT, { ...OLDER, own: OLDER.source })).toBe('current');
		expect(freshnessOf(front(), TEXT, NEWER)).toBe('current');
		expect(freshnessOf(front(), TEXT, { ...OLDER, own: undefined })).toBe('current');
		expect(freshnessOf(front(), TEXT, { ...OLDER, source: undefined })).toBe('current');
	});

	test('a note that names the source text holds, whole or abbreviated', () => {
		for (const id of [ID, ID.slice(0, PRINTED_ID)]) {
			const note = front(`comparedWith: ${id}`, `unchangedBecause: ${REASON}`);
			expect(freshnessOf(note, TEXT, OLDER)).toBe('current');
		}
	});

	test.each([
		['other text', [`comparedWith: ${OTHER}`, `unchangedBecause: ${REASON}`]],
		['no reason', [`comparedWith: ${ID}`]],
		['an empty reason', [`comparedWith: ${ID}`, 'unchangedBecause: "  "']],
		['a prefix too short', [`comparedWith: ${ID.slice(0, 12)}`, `unchangedBecause: ${REASON}`]],
		['an id the reader refused', [`comparedWith: '${ID}'`, `unchangedBecause: ${REASON}`]],
		['a reason the reader refused', [`comparedWith: ${ID}`, 'unchangedBecause: One word: colour.']],
	])('a note with %s is stale, though the dates alone say current', (_name, lines) => {
		expect(freshnessOf(front(...lines), TEXT, NEWER)).toBe('stale');
		// And before the file is committed, which is when its author is looking.
		expect(freshnessOf(front(...lines), TEXT, { ...NEWER, own: undefined })).toBe('stale');
	});
});

describe('staleFinding', () => {
	const SOURCE = { text: TEXT, repoPath: 'docs/site/content/en/x.md' };
	const about = (...lines: string[]) => staleFinding('The ar translation', front(...lines), SOURCE);
	const printed = ID.slice(0, PRINTED_ID);

	test('with no note it prints both lines, and they are lines the reader accepts', () => {
		const { message, remediation } = about();
		expect(message).toBe('The ar translation is older than its source.');
		const id = /comparedWith: (\S+) and unchangedBecause:/.exec(remediation)?.[1];
		expect(id).toBe(printed);
		expect(
			freshnessOf(front(`comparedWith: ${id}`, `unchangedBecause: ${REASON}`), TEXT, OLDER),
		).toBe('current');
	});

	test('with an outdated note it gives the diff between the two texts', () => {
		const { message, remediation } = about(`comparedWith: ${OTHER}`, `unchangedBecause: ${REASON}`);
		expect(message).toContain(OTHER);
		expect(remediation).toContain(`git diff ${OTHER} docs/site/content/en/x.md`);
		expect(remediation).toContain(`comparedWith: ${printed}`);
		expect(remediation).toContain('remove both lines');
	});

	test('it never asks for a line that is already there, because a key given twice is refused', () => {
		const reason = `unchangedBecause: ${REASON}`;
		expect(about(reason).remediation).toContain(`add comparedWith: ${printed} beside the reason`);
		expect(about(`comparedWith: ${ID.slice(0, 12)}`, reason).remediation).toMatch(
			/^Write compared/,
		);
		expect(about(`comparedWith: '${ID}'`, reason).remediation).toMatch(/^Write comparedWith/);
		for (const bad of ['true', '"  "', 'One word: colour.']) {
			const { message, remediation } = about(`comparedWith: ${ID}`, `unchangedBecause: ${bad}`);
			expect(message).toContain('cannot be read as a reason');
			expect(remediation).toMatch(/^Write that line again/);
		}
	});

	test('with no reason at all it asks for one', () => {
		expect(about(`comparedWith: ${ID}`).message).toContain('gives no reason');
	});
});

describe('misplacedNote', () => {
	test('a value the reader refused is there, so nothing says it is missing', () => {
		const note = front(`comparedWith: '${ID}'`, `unchangedBecause: ${REASON}`);
		expect(note.problems).toHaveLength(1);
		expect(misplacedNote(note, 'content/ar/x.md', 'ar', undefined)).toEqual([]);
	});

	test('a reason with no id is given the id, since a page the dates call current prints none', () => {
		const [finding] = misplacedNote(front(`unchangedBecause: ${REASON}`), 'content/ar/x.md', 'ar', {
			text: TEXT,
			repoPath: 'docs/site/content/en/x.md',
		});
		expect(finding?.remediation).toContain(`Add comparedWith: ${ID.slice(0, PRINTED_ID)} if`);
	});

	test('a reason is not linted as prose, and a title is', () => {
		const values = front(`unchangedBecause: ${REASON}`).prose.map((segment) => segment.folded.text);
		expect(values).toEqual(['x']);
	});
});

// ---------------------------------------------------------------------------
// The whole way through a build
// ---------------------------------------------------------------------------

const PAGE = 'guide/first-tag';
const english = (kind: string): string => `docs/site/${kind.replace('*', 'en')}.md`;
const arabic = (kind: string): string => `docs/site/${kind.replace('*', 'ar')}.md`;
const FILES = { page: `content/*/${PAGE}`, snippet: 'snippets/*/safety-note' } as const;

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

function git(repo: string, at: string, ...args: string[]): void {
	const identity = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com'];
	execFileSync('git', [...identity, '-c', 'commit.gpgsign=false', ...args], {
		cwd: repo,
		stdio: 'ignore',
		env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at },
	});
}

function commit(repo: string, at: string): void {
	git(repo, at, 'add', '-A');
	git(repo, at, 'commit', '-q', '--no-verify', '-m', 'change a page');
}

const build = (repo: string): BuildResult => buildBundle(repo, { generator: GENERATOR });

function findings(result: BuildResult, rule: string, file: string): Finding[] {
	return result.lint.all.filter(
		(finding) =>
			finding.rule === rule &&
			'file' in finding.location &&
			`docs/site/${finding.location.file}` === file,
	);
}

/** What the check tells somebody to write, read out of its own finding. */
function printedId(repo: string, file: string): string {
	const [finding] = findings(build(repo), 'translation-stale', file);
	const id = /comparedWith: ([0-9a-f]+)/.exec(finding?.remediation ?? '')?.[1];
	if (id === undefined) throw new Error(`No finding for ${file} prints an id.`);
	return id;
}

const withNote =
	(id: string, reason = REASON) =>
	(text: string): string =>
		text.replace(/^---\n/, `---\ncomparedWith: ${id}\nunchangedBecause: ${reason}\n`);

/** Findings about the note's own file: nothing at all is what a note that holds leaves. */
const complaints = (repo: string, file: string): string[] => {
	const result = build(repo);
	return ['translation-stale', 'front-matter-invalid', 'internal-leak'].flatMap((rule) =>
		findings(result, rule, file).map((finding) => `${finding.rule}: ${finding.message}`),
	);
};

describe.each(Object.entries(FILES))('a %s compared with a changed source', (_name, kind) => {
	const [source, translation] = [english(kind), arabic(kind)];

	test('is stale until it says so, and what the check prints is what makes it current', () => {
		const repo = corpus();
		edit(repo, translation, withNote(printedId(repo, translation)));
		// Not committed yet, so its date is still the old one and only the note can say this.
		expect(complaints(repo, translation)).toEqual([]);
		commit(repo, '2026-07-01T00:00:00Z');
		expect(complaints(repo, translation)).toEqual([]);
	}, 60_000);

	test('goes stale when the source changes, and an edit to the translation does not hide it', () => {
		const repo = corpus();
		const compared = printedId(repo, translation);
		edit(repo, translation, withNote(compared));
		commit(repo, '2026-07-01T00:00:00Z');
		edit(repo, source, (text) => `${text}\nOne more sentence.\n`);
		const [finding] = findings(build(repo), 'translation-stale', translation);
		const diff = /git (diff [0-9a-f]+ \S+), from/.exec(finding?.remediation ?? '')?.[1];
		// Before the source is committed, which is when somebody is most likely to run it.
		const shown = execFileSync('git', (diff ?? '').split(' '), { cwd: repo }).toString();
		expect(shown).toContain('+One more sentence.');
		commit(repo, '2026-07-02T00:00:00Z');
		edit(repo, translation, (text) => text.replace(REASON, 'The English only moved one comma.'));
		commit(repo, '2026-07-03T00:00:00Z');
		expect(complaints(repo, translation)).toEqual([expect.stringContaining(compared)]);

		// Retranslated: both lines go, and the dates decide again.
		edit(repo, translation, (text) => text.replace(/comparedWith:.*\nunchangedBecause:.*\n/, ''));
		commit(repo, '2026-07-04T00:00:00Z');
		expect(complaints(repo, translation)).toEqual([]);
	}, 60_000);

	test('a note that is wrong is reported where it is', () => {
		const wrong: [string, string, string][] = [
			[source, `comparedWith: ${ID}\nunchangedBecause: ${REASON}`, 'comparedWith: a source file'],
			[translation, `unchangedBecause: ${REASON}`, 'unchangedBecause: there is no comparedWith'],
			[translation, `comparedwith: ${ID}`, 'Unrecognized key'],
			[translation, `comparedWith: ${ID}\nunchangedBecause: ok`, 'unchangedBecause: Too small'],
		];
		for (const [file, lines, expected] of wrong) {
			const repo = corpus();
			edit(repo, file, (text) => text.replace(/^---\n/, `---\n${lines}\n`));
			commit(repo, '2026-07-01T00:00:00Z');
			expect(complaints(repo, file).join('\n')).toContain(expected);
		}
	}, 120_000);
});

describe('one mistake is reported once', () => {
	const invalid = (repo: string, file: string): string[] =>
		findings(build(repo), 'front-matter-invalid', file).map((finding) => finding.message);

	test.each(Object.values(FILES))(
		'a malformed id on a source file, %s',
		(kind) => {
			const repo = corpus();
			edit(repo, english(kind), (text) => text.replace(/^---\n/, '---\ncomparedWith: main\n'));
			expect(invalid(repo, english(kind))).toEqual([
				'comparedWith: a source file is not compared with anything.',
			]);
		},
		60_000,
	);

	test('a snippet title the reader refused', () => {
		const repo = corpus();
		edit(repo, arabic(FILES.snippet), (text) => text.replace(/^title: .*$/m, "title: 'x'"));
		expect(invalid(repo, arabic(FILES.snippet))).toEqual([
			expect.stringContaining('single-quoted scalar'),
		]);
	}, 60_000);
});

describe('what does not change a word leaves a note alone', () => {
	const [source, translation] = [english(FILES.page), arabic(FILES.page)];

	test('a squash, which gives the same text another commit', () => {
		const repo = corpus();
		git(repo, '2026-07-01T00:00:00Z', 'checkout', '-q', '-b', 'topic');
		edit(repo, source, (text) => `${text}\nOne more sentence.\n`);
		commit(repo, '2026-07-01T00:00:00Z');
		edit(repo, translation, withNote(printedId(repo, translation)));
		commit(repo, '2026-07-02T00:00:00Z');
		git(repo, '2026-07-03T00:00:00Z', 'checkout', '-q', '-');
		git(repo, '2026-07-03T00:00:00Z', 'merge', '--squash', 'topic');
		commit(repo, '2026-07-03T00:00:00Z');
		expect(complaints(repo, translation)).toEqual([]);
	}, 60_000);

	test('and a merge that takes the other side whole does change it', () => {
		// The log walk lists a merge's file only where it differs from every parent, so it goes
		// on naming the discarded side when that one is newer. The text is what was adopted.
		const repo = corpus();
		git(repo, '2026-07-01T00:00:00Z', 'checkout', '-q', '-b', 'rewrite');
		edit(repo, source, (text) => `${text}\nA rewritten ending.\n`);
		commit(repo, '2026-07-01T00:00:00Z');
		git(repo, '2026-07-02T00:00:00Z', 'checkout', '-q', '-');
		edit(repo, source, (text) => `${text}\nA small correction.\n`);
		commit(repo, '2026-07-02T00:00:00Z');
		edit(repo, translation, withNote(printedId(repo, translation)));
		commit(repo, '2026-07-03T00:00:00Z');
		expect(complaints(repo, translation)).toEqual([]);

		git(repo, '2026-07-04T00:00:00Z', 'merge', '-q', '--no-edit', '-X', 'theirs', 'rewrite');
		expect(readFileSync(join(repo, source), 'utf8')).toContain('A rewritten ending.');
		expect(readFileSync(join(repo, source), 'utf8')).not.toContain('A small correction.');
		expect(complaints(repo, translation)).toHaveLength(1);
	}, 60_000);
});

describe('a bundle', () => {
	test('carries nothing of a note, on a page or on a snippet', () => {
		const repo = corpus();
		const written: string[] = [];
		for (const kind of Object.values(FILES)) {
			const id = printedId(repo, arabic(kind));
			written.push(id);
			edit(repo, arabic(kind), withNote(id, 'A reason nobody outside should read.'));
		}
		commit(repo, '2026-07-01T00:00:00Z');

		const result = build(repo);
		expect(result.manifest.pages[PAGE]?.locales.ar?.state).toBe('current');
		const published = [
			JSON.stringify(result.manifest),
			...result.objects.map(({ key, bytes }) =>
				key.endsWith('.gz')
					? gunzipMember(bytes).toString('utf8')
					: Buffer.from(bytes).toString('latin1'),
			),
		];
		expect(published.length).toBeGreaterThan(20);
		for (const secret of ['comparedWith', 'unchangedBecause', 'nobody outside', ...written]) {
			expect(published.filter((text) => text.includes(secret))).toEqual([]);
		}
	}, 60_000);
});
