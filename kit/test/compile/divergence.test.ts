/**
 * The cases where two halves of one bundle disagreed about the same page.
 *
 * Every test here perturbs the corpus rather than reading it, because the corpus reaches
 * none of these: each was found by an adversarial review and each was green in 1599
 * tests. That is the shape they have in common. The compiler builds several
 * representations of one address (a page payload, a search index, raw markdown, a
 * manifest record, a coverage row) and any two of them can be built from different lists.
 * A reader meets the disagreement, never the build: a search result with no page behind
 * it, a Japanese page with an English fragment in it, a coverage row that counts an
 * untranslated page as translated.
 *
 * A `describe` here is one perturbation. The corpus is materialised once and copied per
 * test, because materialising replays eight commits and costs about a second and a half,
 * and because a test that mutates the tree must not be able to reach the next one.
 */

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { materialiseCorpus, FIXTURE_LOCALES } from '../../../fixtures/index.js';
import { SOURCE_LOCALE, type Locale } from '../../../src/contracts/locales.js';
import { pageKey, rawKey, searchKey } from '../../../src/contracts/manifest.js';
import type { SearchIndex } from '../../../src/contracts/search.js';
import { searchIndex } from '../../../src/search/query.js';
import { compiledPageSchema } from '../../src/contracts/bundle.schema.js';
import { buildBundle, type BuildResult } from '../../src/compile/build.js';
import { scaffold } from '../../src/commands/scaffold.js';
import { NO_EXEC } from '../../src/exec/run.js';
import { invoke } from '../../src/registry/command.js';
import { TODO_TRANSLATE_PAGE } from '../../src/templates/page.js';

import { rawDestinations, unservedInternalLinks } from './destinations.js';

const GENERATOR = '@hex-pro/docs-kit@0.1.0';

let root: string;
let template: string;
let copies = 0;

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'hexdocs-divergence-'));
	template = materialiseCorpus(join(root, 'template')).root;
});

afterAll(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A private copy of the materialised corpus, git history and all. */
function corpus(): string {
	copies += 1;
	const target = join(root, `copy-${copies}`);
	cpSync(template, target, { recursive: true, dereference: false, verbatimSymlinks: true });
	return target;
}

const site = (repo: string, path: string): string => join(repo, 'docs', 'site', path);

/**
 * Commits what is in the tree, so the perturbed file has a committer date.
 *
 * Without one `dateOf` returns undefined and every state falls back to `current`, which
 * would make a staleness assertion below pass for the wrong reason.
 */
function commit(repo: string, message: string, at = '2026-06-01T00:00:00Z'): void {
	execFileSync('git', ['add', '-A'], { cwd: repo, stdio: 'ignore' });
	execFileSync('git', ['commit', '-m', message, '--no-verify'], {
		cwd: repo,
		stdio: 'ignore',
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 'Fixture',
			GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
			GIT_COMMITTER_NAME: 'Fixture',
			GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
			GIT_AUTHOR_DATE: at,
			GIT_COMMITTER_DATE: at,
		},
	});
}

const build = (repo: string): BuildResult => buildBundle(repo, { generator: GENERATOR });

/** One object out of the bundle, gunzipped and parsed. */
function objectJson(result: BuildResult, key: string): Record<string, unknown> {
	const object = result.objects.find((candidate) => candidate.key === key);
	expect(object, `${key} is not in the bundle`).toBeDefined();
	return JSON.parse(gunzipSync((object as { bytes: Buffer }).bytes).toString('utf8')) as Record<
		string,
		unknown
	>;
}

function objectText(result: BuildResult, key: string): string {
	const object = result.objects.find((candidate) => candidate.key === key);
	expect(object, `${key} is not in the bundle`).toBeDefined();
	return gunzipSync((object as { bytes: Buffer }).bytes).toString('utf8');
}

describe('a page with no source-locale file', () => {
	test('is in neither the manifest nor any search index', () => {
		// The page-record loop skipped a slug with no English file; the search loop iterated
		// the same published set without that guard. So a French reader searched, got a row
		// that rendered correctly with the real title, clicked it, and the bundle carried no
		// payload to render. `prefetch` reads `manifest.objects` and had downloaded nothing,
		// so the 404 was structural rather than a cache miss, and the only finding raised was
		// `translation-missing`, a warning under the default parity.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/fr/secours.md'),
			'---\ntitle: Secours\ndescription: Une page qui n’existe qu’en français.\n---\n\n## Première étape\n\nAppuyez sur le bouton.\n',
		);
		commit(repo, 'add a French-only page');

		const result = build(repo);
		expect(Object.keys(result.manifest.pages)).not.toContain('secours');
		expect(result.objects.map((object) => object.key)).not.toContain(pageKey('fr', 'secours'));

		const index = objectJson(result, searchKey('fr'));
		const docs = index.docs as { slug: string }[];
		expect(docs.map((doc) => doc.slug)).not.toContain('secours');
		// Both directions: every slug the index does carry has a manifest record, which is
		// the invariant the manifest states for nav and redirects and cannot check here
		// because it cannot see inside a gzipped object.
		for (const doc of docs) expect(Object.keys(result.manifest.pages)).toContain(doc.slug);
	});

	test('is not a link target, so a link and a nav entry naming it are reported', () => {
		// The link resolver was handed every published slug, and the page records are that
		// set minus the slugs with no source-locale file. So a link to this page resolved with
		// no finding, the raw markdown carried `hexdocs:page/secours.md`, the payload carried
		// an internal link, and a site, which builds its route rows from `manifest.pages`,
		// answered both with a 404. The nav check had the same hole, and the entry was
		// dropped from `manifest.nav` with nothing said. The only finding naming the page was
		// `translation-missing`, a warning under the default parity, so a clean project
		// published it.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/fr/secours.md'),
			'---\ntitle: Secours\ndescription: Une page qui n’existe qu’en français.\n---\n\n## Première étape\n\nAppuyez sur le bouton.\n',
		);
		const home = site(repo, 'content/en/index.md');
		writeFileSync(home, `${readFileSync(home, 'utf8')}\nSee [the rescue page](secours.md) too.\n`);
		const navFile = site(repo, 'nav.json');
		const nav = JSON.parse(readFileSync(navFile, 'utf8')) as { items: unknown[] };
		nav.items.push({ doc: 'secours' });
		writeFileSync(navFile, JSON.stringify(nav, null, '\t'));
		commit(repo, 'link and list a French-only page');

		const result = build(repo);
		const reported = result.lint.envelope.findings
			.filter((finding) => finding.rule === 'link-resolves' && finding.message.includes('secours'))
			.map((finding) => ({
				file: finding.location.kind === 'file' ? finding.location.file : undefined,
				severity: finding.severity,
				// The page exists, in French. A message saying no page has the slug sends the
				// author to check a path that is spelled correctly.
				namesTheMissingFile: finding.message.includes('no en file'),
			}))
			.sort((a, b) => ((a.file ?? '') < (b.file ?? '') ? -1 : 1));
		expect(reported).toEqual([
			{ file: 'content/en/index.md', severity: 'error', namesTheMissingFile: true },
			{ file: 'nav.json', severity: 'error', namesTheMissingFile: true },
		]);

		// And no object points a reader at it. The raw markdown keeps the link as it was
		// typed, which is the spelling of a destination the compiler refused and carries the
		// error above, rather than a token a site turns into an address it has no route for.
		const raw = rawDestinations(result);
		expect(raw.offending).toEqual([]);
		expect(raw.unresolved).toEqual(['raw/en/index.md.gz: secours.md']);
		expect(unservedInternalLinks(result).offending).toEqual([]);
	});

	test('an English page deleted with its translations left behind is reported at every link', () => {
		// The way this state actually arises. Without the leftover translations the same
		// deletion was already a `link-resolves` error at every inbound link; with them, the
		// build added one warning, no error, and published a dangling link from every page
		// in every language that linked the deleted one.
		const repo = corpus();
		rmSync(site(repo, 'content/en/guide/troubleshooting.md'));
		commit(repo, 'delete the English troubleshooting page');

		const result = build(repo);
		expect(result.manifest.pages['guide/troubleshooting']).toBeUndefined();

		const reported = result.lint.envelope.findings.filter(
			(finding) =>
				finding.rule === 'link-resolves' && finding.message.includes('guide/troubleshooting'),
		);
		const files = reported.map((finding) =>
			finding.location.kind === 'file' ? finding.location.file : '',
		);
		expect(files).toContain('nav.json');
		// Every language links the page, so every language has to report it: the resolver
		// reads the source locale for a link written in any of them.
		const locales = new Set(
			files.filter((file) => file.startsWith('content/')).map((file) => file.split('/')[1]),
		);
		expect([...locales].sort()).toEqual([...FIXTURE_LOCALES].sort());
		for (const finding of reported) expect(finding.severity).toBe('error');

		const raw = rawDestinations(result);
		expect(raw.offending).toEqual([]);
		expect(raw.seen.page).toBeGreaterThan(0);
		// One refused destination per reported link: no page that links the deleted one
		// links it in a snippet, and neither leftover translation links itself, so every
		// destination left as typed in a published object is a finding above and the other
		// way round.
		expect(raw.unresolved).toHaveLength(files.filter((file) => file.startsWith('content/')).length);
		expect(unservedInternalLinks(result).offending).toEqual([]);
	});
});

describe('two asset files with identical bytes', () => {
	test('publish one record and one object', () => {
		// `assetBytes` was keyed by digest and deduped nothing that reached the manifest,
		// because the records and the object list were built once per path. The comment
		// above it claimed the opposite, which is the worse half: it is how the guard got
		// trusted.
		const repo = corpus();
		const original = readFileSync(site(repo, 'assets/scan-screen.png'));
		writeFileSync(site(repo, 'assets/scan-screen-copy.png'), original);
		commit(repo, 'copy an asset under a second name');

		const result = build(repo);
		expect(result.manifestProblems).toEqual([]);

		const digests = result.manifest.assets.map((asset) => asset.sha256);
		expect(new Set(digests).size).toBe(digests.length);

		const keys = result.objects.map((object) => object.key);
		expect(new Set(keys).size).toBe(keys.length);
		expect(result.manifest.counts.objects).toBe(new Set(keys).size);
	});
});

describe('a link to a draft', () => {
	test('is reported, because the bundle does not carry the draft', () => {
		// The resolver was handed every slug rather than the published set, so a published
		// page could link to a page held back as a draft and `link-resolves` said nothing.
		// A draft is the page most likely to be linked before it is ready, which is what
		// makes this the case the rule exists for.
		const repo = corpus();
		const page = site(repo, 'content/en/index.md');
		writeFileSync(
			page,
			`${readFileSync(page, 'utf8')}\nSee the [scratch notes](notes/scratch.md) as well.\n`,
		);
		commit(repo, 'link a draft from a published page');

		const result = build(repo);
		const reported = result.lint.envelope.findings.filter(
			(finding) => finding.rule === 'link-resolves' && finding.message.includes('notes/scratch'),
		);
		expect(reported).toHaveLength(1);
		expect(reported[0]?.severity).toBe('error');
	});

	test('resolves when the drafts are in the bundle', () => {
		// The preview build. Narrowing the target set must not break the one mode where the
		// draft really is published, which is the way this fix could have been wrong.
		const repo = corpus();
		const page = site(repo, 'content/en/index.md');
		writeFileSync(
			page,
			`${readFileSync(page, 'utf8')}\nSee the [scratch notes](notes/scratch.md) as well.\n`,
		);
		commit(repo, 'link a draft from a published page');

		const result = buildBundle(repo, { generator: GENERATOR, includeDrafts: true });
		expect(
			result.lint.envelope.findings.filter((finding) => finding.rule === 'link-resolves'),
		).toHaveLength(0);
		expect(Object.keys(result.manifest.pages)).toContain('notes/scratch');
	});
});

describe('a page scaffolded into a locale by hexdocs scaffold', () => {
	test('is indexed in that locale with the source page a reader is served, not the stub', async () => {
		// The scaffolder writes the source's headings with a TODO under each, and
		// `translated: false`. A reader has to be served the source page at that address,
		// because a scaffolded file is not a translation, and the raw markdown already was.
		// The index was built from the locale's own compiled page whenever the locale
		// had a file, so the French index answered "TODO" with every section of the page and
		// held none of the English prose a French reader actually lands on.
		//
		// The corpus cannot show it: its one scaffolded file is a byte copy of the English
		// page, so the stub and the source index the same words. So the file here comes from
		// the real command, and the test says what it wrote before relying on it.
		const repo = corpus();
		const out = await invoke(
			scaffold,
			{ kind: 'page', slug: 'guide/troubleshooting', locale: ['fr'], root: repo },
			{
				cwd: repo,
				kitVersion: GENERATOR,
				exec: NO_EXEC,
				write: null,
				now: () => new Date('2026-06-01T00:00:00Z'),
				log: () => undefined,
			},
		);
		const files = (out.data as unknown as { files: { path: string; contents: string }[] }).files;
		expect(files.map((file) => file.path)).toEqual([
			'docs/site/content/fr/guide/troubleshooting.md',
		]);
		const stub = (files[0] as { contents: string }).contents;
		expect(stub).toContain(TODO_TRANSLATE_PAGE);
		expect(stub).not.toContain('antenna');
		writeFileSync(join(repo, 'docs/site/content/fr/guide/troubleshooting.md'), stub);
		commit(repo, 'scaffold the French troubleshooting page');

		const result = build(repo);
		expect(result.manifest.pages['guide/troubleshooting']?.locales.fr?.state).toBe('scaffolded');

		const index = objectJson(result, searchKey('fr')) as unknown as SearchIndex;
		const onPage = (query: string) =>
			searchIndex(index, query).filter((hit) => hit.doc.slug === 'guide/troubleshooting');
		expect(onPage('TODO')).toEqual([]);
		// A word only the English body has, so a hit on it is the source page's prose.
		expect(onPage('antenna').length).toBeGreaterThan(0);
		// And marked as text in the wrong language, which is what the result row's notice
		// reads, the same state a page with no French file at all gets.
		const docs = index.docs.filter((doc) => doc.slug === 'guide/troubleshooting');
		expect(new Set(docs.map((doc) => doc.translated))).toEqual(new Set(['missing']));
	});
});

describe('a scaffolded snippet', () => {
	test('makes the page that includes it read scaffolded', () => {
		// A snippet's state came from git dates alone, so it could never be `scaffolded`, so
		// the worst-of reduction had nothing to reduce. The Chinese page rendered the English
		// legend table verbatim and published as `current`, its coverage row counted it as
		// translated, and the lint summary was byte-identical to a clean build.
		const repo = corpus();
		const english = readFileSync(site(repo, 'snippets/en/legend.md'), 'utf8');
		const body = english.slice(english.indexOf('---', 3) + 3);
		writeFileSync(
			site(repo, 'snippets/zh/legend.md'),
			`---\ntitle: 图例\ntranslated: false\n---\n${body}`,
		);
		commit(repo, 'scaffold the Chinese legend');

		const result = build(repo);
		const compiled = result.pages.get('reference/chip-support');
		expect(compiled?.get('zh')?.page.translation.state).toBe('scaffolded');

		// The manifest keeps the page's own state and the coverage row counts that, both
		// deliberately: a translator needs to know which files to open, and this page's own
		// Chinese file is translated. The effective state above is what the reader's notice
		// shows. Asserting both here is what stops a later change collapsing the two into
		// one number, which would either hide the notice or send a translator to a file
		// that is already done.
		expect(result.manifest.pages['reference/chip-support']?.locales.zh?.state).toBe('current');
		expect(result.manifest.coverage.zh?.scaffolded).toBe(0);

		// And the manifest says so beside it, which is the case the field exists for. The
		// served page carries a fallback notice and `noindex` in Chinese, and a consuming
		// site choosing this page's hreflang set and sitemap rows reads the manifest and
		// nothing else. With only `state` it would name this address as an indexable
		// alternate. The corpus's own divergence is a stale snippet, and stale stays
		// indexable, so this perturbation is the only place the difference is visible.
		expect(result.manifest.pages['reference/chip-support']?.locales.zh?.effective).toBe(
			'scaffolded',
		);
		expect(result.manifest.pages['reference/chip-support']?.locales.en).not.toHaveProperty(
			'effective',
		);

		// The search index chooses the page by its own state, as `servedLocale` does, and this is
		// the one case where own and effective part. The page is a real Chinese translation
		// and is served in Chinese, so its Chinese prose is what the index has to hold;
		// choosing by the effective state would index the English page at a Chinese address.
		// The effective state is still what marks the result, so every section reads missing.
		const index = objectJson(result, searchKey('zh')) as unknown as SearchIndex;
		expect(
			searchIndex(index, '三家供应商的空白标签').some(
				(hit) => hit.doc.slug === 'reference/chip-support',
			),
		).toBe(true);
		const docs = index.docs.filter((doc) => doc.slug === 'reference/chip-support');
		expect(new Set(docs.map((doc) => doc.translated))).toEqual(new Set(['missing']));
	});

	test('and the source locale is still the source', () => {
		// The English snippet is byte-identical to itself, which is the input that would
		// make a body comparison call the source language scaffolded.
		const result = build(corpus());
		const compiled = result.pages.get('reference/chip-support');
		expect(compiled?.get('en')?.page.translation.state).toBe('source');
		expect(result.manifest.pages['reference/chip-support']?.locales.en?.state).toBe('source');
	});
});

describe('a snippet a locale does not have', () => {
	test('does not put the source language into that locale’s raw markdown', () => {
		// The AST half refuses this fallback and its remediation says why: it injects
		// English into a translated page while the page still reads current. The raw
		// markdown half did exactly what the resolver refuses, so `<slug>.md` and
		// `llms-full.txt` served a Japanese page with an English table inside it while the
		// page payload for the same address correctly dropped the include. The directive
		// line goes too, as it does from the payload: it used to stay as literal text, which
		// is syntax no reader of the raw markdown can do anything with.
		const repo = corpus();
		rmSync(site(repo, 'snippets/ja/legend.md'));
		commit(repo, 'delete the Japanese legend');

		const result = build(repo);
		const raw = objectText(result, rawKey('ja', 'reference/chip-support'));
		const english = readFileSync(site(repo, 'snippets/en/legend.md'), 'utf8');
		const marker = (english.match(/^\|.*$/m) as string[])[0] as string;
		expect(raw).not.toContain(marker);
		expect(raw).not.toContain('::include');
		// The rest of the page is still there, so the line went rather than the page.
		expect(raw).toContain('| :--- | --- | :---: | --- | ---: |');
		expect(
			result.lint.envelope.findings.some((finding) => finding.rule === 'snippet-resolves'),
		).toBe(true);
	});
});

describe('a link and an image in a snippet', () => {
	test('reach the raw markdown of every page that includes the snippet, rewritten', () => {
		// A snippet's destinations have the snippet's line numbers, and the page's parse
		// never sees them, so a rewrite taken only from the page's own parse would leave a
		// transcluded link relative in every page that includes it. The corpus has no link
		// in a snippet, which is why this perturbation exists.
		const repo = corpus();
		const snippet = site(repo, 'snippets/en/safety-note.md');
		writeFileSync(
			snippet,
			`${readFileSync(snippet, 'utf8')}\nSee [the matrix](reference/chip-support.md#ntag-21x) and ![the sheet](../../assets/scan-screen.png).\n`,
		);
		commit(repo, 'link from a snippet');

		const result = build(repo);
		const including = [...result.pages]
			.filter(([, byLocale]) => byLocale.get('en')?.page.snippets.includes('safety-note'))
			.map(([slug]) => slug);
		expect(including.length).toBeGreaterThan(1);
		// The screenshot, which is the corpus's one PNG of its size. The cutout is a PNG too.
		const asset = result.manifest.assets.find(
			(entry) => entry.ext === 'png' && entry.width === 160 && entry.height === 200,
		);
		expect(asset).toBeDefined();
		for (const slug of including) {
			const raw = objectText(result, rawKey(SOURCE_LOCALE as Locale, slug));
			expect(raw, slug).toContain('[the matrix](hexdocs:page/reference/chip-support.md#ntag-21x)');
			expect(raw, slug).toContain(`![the sheet](hexdocs:asset/${asset?.sha256}.png)`);
		}
		// Linted once as its own file, so no link finding names the snippet.
		expect(
			result.lint.envelope.findings.filter((finding) => finding.rule === 'link-resolves'),
		).toEqual([]);
	});
});

describe('a fence that documents the authoring syntax', () => {
	test('is not rewritten in the raw markdown', () => {
		// `rawMarkdown` walked the source lines with no block state, so both of its rewrites
		// fired inside a code fence: an `::include` sample was replaced by the snippet's
		// whole body and a sample comment was deleted, while the rendered page correctly
		// showed both as code. Two published representations of one address disagreed and
		// nothing reported it.
		const repo = corpus();
		const page = site(repo, 'content/en/reference/api.md');
		writeFileSync(
			page,
			`${readFileSync(page, 'utf8')}\n## Authoring\n\n\`\`\`markdown\n::include[safety-note]\n<!-- a comment shown as part of the sample -->\n\`\`\`\n`,
		);
		commit(repo, 'document the authoring syntax in a fence');

		const result = build(repo);
		const raw = objectText(result, rawKey(SOURCE_LOCALE as Locale, 'reference/api'));
		expect(raw).toContain('::include[safety-note]');
		expect(raw).toContain('<!-- a comment shown as part of the sample -->');
		// The include outside a fence is still expanded, so this is not a fence-shaped way
		// of turning the expansion off.
		const chip = objectText(result, rawKey(SOURCE_LOCALE as Locale, 'reference/chip-support'));
		expect(chip).not.toContain('::include[legend]');
	});
});

describe('the deny scan', () => {
	test('reads a fence body, inline code and a link target', () => {
		// Both deny rules read `ProseSegment`s, which have inline code removed and code
		// fences never present. So a device UDID in a sample command, an internal tree name
		// in backticks and either of them in a link href were invisible, and every one of
		// those bytes is published in both the page payload and the raw markdown. The
		// contract for the deny list already said the scan covers "every published string
		// and the raw markdown", which is the half that makes this worse than a gap: the
		// rule that stands between a UDID and a public mirror was documented as covering
		// ground it did not.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/en/developer/pairing.md'),
			[
				'---',
				'title: Pairing a test device',
				'description: How the rig is paired before a run.',
				'---',
				'',
				'## Pairing',
				'',
				'```bash',
				'xcrun devicectl device install app --device 00008030-001C24E60C31802E',
				'```',
				'',
				'The rig lives in `station-pack-alpha` on the build host.',
				'',
				'See the [setup notes](https://example.com/station-pack-beta/setup) for more.',
				'',
			].join('\n'),
		);
		commit(repo, 'add a page that leaks in three places prose cannot see');

		const result = build(repo);
		const onPage = result.lint.envelope.findings.filter(
			(finding) =>
				finding.location.kind === 'file' &&
				finding.location.file === 'content/en/developer/pairing.md',
		);

		const leaks = onPage.filter((finding) => finding.rule === 'internal-leak');
		const lines = leaks.map((finding) =>
			finding.location.kind === 'file' ? finding.location.line : undefined,
		);
		// The fence body, the inline code and the link href, at the lines they were typed.
		expect(lines).toEqual([9, 12, 14]);
		// The excerpt stays null on every one of them: a finding that quoted the match
		// would copy the identifier into the report, the CI log and whatever reads them
		// next, which is the whole reason this rule reports a pattern id and a line.
		for (const leak of leaks) expect(leak.excerpt).toBeNull();
	});

	test('reports one occurrence once, from the position in the file', () => {
		// The scan has two inputs and they overlap: an ordinary sentence is in the raw lines
		// and in the prose. Reporting a leak twice is how a report stops being read.
		//
		// The bold word before the name is there because it is the case that looks like it
		// should produce two positions and does not: a prose segment's run map records the
		// source column of every run, so prose and the raw line both say column 13, and
		// `runLint` collapses the pair. Asserting the column as well as the count is what
		// makes this a test of that property rather than of the count alone.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/en/developer/pairing.md'),
			[
				'---',
				'title: Pairing a test device',
				'description: How the rig is paired before a run.',
				'---',
				'',
				'## Pairing',
				'',
				'The **new** Contoso Tap reader behaves differently here.',
				'',
			].join('\n'),
		);
		commit(repo, 'name a competitor in ordinary prose');

		const result = build(repo);
		const named = result.lint.envelope.findings.filter(
			(finding) =>
				finding.rule === 'no-competitor-name' &&
				finding.location.kind === 'file' &&
				finding.location.file === 'content/en/developer/pairing.md',
		);
		expect(named).toHaveLength(1);
		const where = named[0]?.location;
		expect(where?.kind === 'file' ? [where.line, where.column] : undefined).toEqual([8, 13]);
	});

	test('still reads prose, so a name folded across a soft wrap is found', () => {
		// The one thing the raw lines cannot see. "Contoso" and "Tap" on two lines is one
		// string on the published page, and it is line by line that a hand-rolled scan
		// misses it, which is why the prose half is kept rather than replaced.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/en/developer/pairing.md'),
			[
				'---',
				'title: Pairing a test device',
				'description: How the rig is paired before a run.',
				'---',
				'',
				'## Pairing',
				'',
				'The behaviour differs from the Contoso',
				'Tap reader in one respect.',
				'',
			].join('\n'),
		);
		commit(repo, 'fold a competitor name across a soft wrap');

		const result = build(repo);
		expect(
			result.lint.envelope.findings.filter(
				(finding) =>
					finding.rule === 'no-competitor-name' &&
					finding.location.kind === 'file' &&
					finding.location.file === 'content/en/developer/pairing.md',
			),
		).toHaveLength(1);
	});
});

describe('a record the bundle would refuse on read', () => {
	test('front matter that does not validate still compiles to a valid payload', () => {
		// The fallbacks were an empty title and an empty description, and
		// `compiledPageSchema` requires content in both. So the page compiled, the manifest
		// was written, `validateManifestShape` said nothing, and the failure surfaced
		// wherever the payload was next read as a digest mismatch naming no page. The
		// fallbacks are poor on purpose; poor is not the same as invalid.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/en/reference/broken.md'),
			'---\ntitle:\naudience: nobody\n---\n\n## Section\n\nText.\n',
		);
		commit(repo, 'add a page whose front matter does not validate');

		const result = build(repo);
		expect(result.manifestProblems).toEqual([]);
		expect(
			result.lint.envelope.findings.some((finding) => finding.rule === 'front-matter-invalid'),
		).toBe(true);

		const record = result.manifest.pages['reference/broken']?.locales.en;
		expect(record?.title).not.toBe('');
		expect(record?.description).not.toBe('');
		// The slug, which is what the address says and what the search index already chose
		// for the same reason.
		expect(record?.title).toBe('reference/broken');
		expect(record?.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

		// And the payload really does validate, which is the property the manifest check is
		// standing in for on every other build.
		const payload = objectJson(result, pageKey(SOURCE_LOCALE as Locale, 'reference/broken'));
		expect(compiledPageSchema.safeParse(payload).success).toBe(true);
	});

	test('a page git has no date for is reported and still carries a timestamp', () => {
		// An uncommitted page: `dateOf` returns undefined and `sourceUpdated` used to become
		// the empty string, which `utcTimestampSchema` refuses. The commit's own date is the
		// defensible substitute, and the finding is what stops it being silent.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/en/reference/uncommitted.md'),
			'---\ntitle: Not committed yet\ndescription: Present in the tree and absent from the history.\n---\n\n## Section\n\nText.\n',
		);
		// Deliberately no commit.

		const result = build(repo);
		expect(result.manifestProblems).toEqual([]);
		const reported = result.lint.envelope.findings.filter(
			(finding) => finding.rule === 'bundle-file-undated',
		);
		expect(reported).toHaveLength(1);
		expect(reported[0]?.location.kind === 'file' ? reported[0]?.location.file : undefined).toBe(
			'content/en/reference/uncommitted.md',
		);

		const record = result.manifest.pages['reference/uncommitted']?.locales.en;
		expect(record?.updatedAt).toBe(result.manifest.commitTimestamp);
		// And no first publication date. The head's date stands in for the last change because
		// the schema requires one; standing in for the first publication it would be a claim
		// that a page nobody has committed was published with this commit.
		expect(record === undefined || 'createdAt' in record).toBe(false);
	});
});

describe('the first publication date', () => {
	const PAGE =
		'---\ntitle: Notes\ndescription: A page written for this test and nothing else.\n---\n\n## Section\n\nText.\n';

	test('follows a page moved to a new file back to the commit that wrote it', () => {
		// The build half of the walk's rename tests: the date reaches the manifest under the
		// page's new slug, and the last change is the move.
		const repo = corpus();
		writeFileSync(site(repo, 'content/en/reference/notes.md'), PAGE);
		commit(repo, 'add a page', '2026-06-01T00:00:00Z');
		execFileSync(
			'git',
			[
				'mv',
				'docs/site/content/en/reference/notes.md',
				'docs/site/content/en/reference/history.md',
			],
			{
				cwd: repo,
				stdio: 'ignore',
			},
		);
		commit(repo, 'move it', '2026-06-20T00:00:00Z');

		const result = build(repo);
		expect(result.manifestProblems).toEqual([]);
		const record = result.manifest.pages['reference/history']?.locales.en;
		expect([record?.createdAt, record?.updatedAt]).toEqual([
			'2026-06-01T00:00:00Z',
			'2026-06-20T00:00:00Z',
		]);
		// The corpus's own pages keep theirs: imported in January, one revised in March.
		const guide = result.manifest.pages['guide/first-tag']?.locales;
		expect([guide?.en?.createdAt, guide?.en?.updatedAt, guide?.ja?.createdAt]).toEqual([
			'2026-01-05T09:00:00Z',
			'2026-03-15T08:15:00Z',
			'2026-02-10T11:30:00Z',
		]);
	});

	test('a first date later than the last change is left out rather than written', () => {
		// Only committer clocks that disagree can produce it: here the page is added by a commit
		// dated July and changed by its child dated June. Written, the pair would tell a search
		// engine the page was published after it was last modified, and the manifest's own check
		// would refuse the build's output. Left out, the site states a last change and no first
		// publication, which is true.
		const repo = corpus();
		writeFileSync(site(repo, 'content/en/reference/notes.md'), PAGE);
		commit(repo, 'add a page', '2026-07-01T00:00:00Z');
		writeFileSync(site(repo, 'content/en/reference/notes.md'), `${PAGE}\nMore text.\n`);
		commit(repo, 'change it, on a clock a fortnight behind', '2026-06-15T00:00:00Z');

		const result = build(repo);
		expect(result.manifestProblems).toEqual([]);
		const record = result.manifest.pages['reference/notes']?.locales.en;
		expect(record?.updatedAt).toBe('2026-06-15T00:00:00Z');
		expect(record === undefined || 'createdAt' in record).toBe(false);
	});
});

describe('a suppression comment in a snippet', () => {
	test('reaches no published object', () => {
		// `lint.ts` states as a property that no suppression comment ever reaches a bundle,
		// and `rawMarkdown`'s own comment says the same thing about the half nobody would
		// think to look for. Both were true of a page's own body and false through an
		// include: the snippet body was spliced in verbatim, so the comment shipped in
		// `raw/<locale>/<slug>.md` and in `llms-full.txt` for every page including it. The
		// corpus's only suppression lives in a page, which is why the include path was the
		// untested half.
		const repo = corpus();
		const snippet = site(repo, 'snippets/en/safety-note.md');
		const text = readFileSync(snippet, 'utf8');
		const close = text.indexOf('---', 3);
		writeFileSync(
			snippet,
			`${text.slice(0, close + 3)}\n\n<!-- hexdocs-disable-next-line no-em-dash: quoting the packaging verbatim -->\n${text.slice(close + 3)}`,
		);
		commit(repo, 'put a suppression comment in a snippet');

		const result = build(repo);
		// Every object, not the two `safety-note` is included by: a leak in the raw markdown
		// is the case here, and asserting over the whole bundle is what makes this fail if
		// the comment finds a different way out.
		const leaked: string[] = [];
		for (const object of result.objects) {
			const bytes = object.key.endsWith('.gz') ? gunzipSync(object.bytes) : object.bytes;
			if (bytes.toString('utf8').includes('hexdocs-disable')) leaked.push(object.key);
		}
		expect(leaked).toEqual([]);

		// Still read as a suppression, so this is a strip rather than a break. The snippet
		// is parsed once on its own and the comment is recorded there before it is removed,
		// which is why it can be reported as matching nothing: that report is the proof the
		// linter saw it, and the empty list above is the proof no reader will.
		expect(
			result.lint.envelope.findings
				.filter(
					(finding) =>
						finding.location.kind === 'file' &&
						finding.location.file === 'snippets/en/safety-note.md',
				)
				.map((finding) => finding.message),
		).toEqual(['This suppression of "no-em-dash" matched nothing.']);
	});
});

describe('a suppression above a hard-wrapped paragraph', () => {
	test('covers the whole block, and does not change the published page', () => {
		// A suppression matched only the literal next line, and every corpus file is
		// hard-wrapped at about 75 columns, so a house-style finding usually lands on a
		// continuation line. A comment written where an author would write it, above the
		// paragraph, suppressed nothing and was itself reported as matching nothing. The
		// only placement that worked was inside the paragraph, and `stripComments` turns
		// that line blank, which splits the paragraph in two on the published page. For the
		// protected rules, which default to `error` and cannot be lowered, that made a
		// visible change to what the reader sees the only way past a false positive.
		const repo = corpus();
		const body = [
			'---',
			'title: Wrapped',
			'description: A paragraph wrapped the way every page in this corpus is.',
			'---',
			'',
			'## Section',
			'',
			'<!-- hexdocs-disable-next-line no-em-dash: quoting the packaging verbatim -->',
			'The label on the box reads "one tap, one tag" and the packaging',
			'spells it with an \u2014 which is what this page quotes.',
			'',
		].join('\n');
		writeFileSync(site(repo, 'content/en/reference/wrapped.md'), body);
		commit(repo, 'suppress a rule above a hard-wrapped paragraph');

		const result = build(repo);
		const onPage = result.lint.envelope.findings.filter(
			(finding) =>
				finding.location.kind === 'file' &&
				finding.location.file === 'content/en/reference/wrapped.md',
		);
		// Neither the em dash nor a "this suppression matched nothing" info. The page is
		// English-only and in no nav entry, so `translation-missing` and `orphan-page` are
		// what a page written for this test is expected to produce and are not what is under
		// test here.
		expect(
			onPage.filter((finding) => finding.rule === 'no-em-dash').map((finding) => finding.message),
		).toEqual([]);

		// And the page is still one paragraph: the comment sat outside it, so nothing was
		// blanked inside it.
		const payload = objectJson(result, pageKey(SOURCE_LOCALE as Locale, 'reference/wrapped'));
		const blocks = payload.body as { type: string }[];
		expect(blocks.map((block) => block.type)).toEqual(['heading', 'paragraph']);
	});

	test('a suppression above a different block still matches nothing', () => {
		// The widening has to stay narrow. A comment covers the block that starts on the
		// line after it and no other, or a stale suppression at the top of a page would
		// silently cover everything below it.
		const repo = corpus();
		writeFileSync(
			site(repo, 'content/en/reference/wrapped.md'),
			[
				'---',
				'title: Wrapped',
				'description: A paragraph wrapped the way every page in this corpus is.',
				'---',
				'',
				'<!-- hexdocs-disable-next-line no-em-dash: nothing on the next line -->',
				'## Section',
				'',
				'The packaging spells it with an \u2014 two blocks below the comment.',
				'',
			].join('\n'),
		);
		commit(repo, 'suppress a rule above the wrong block');

		const result = build(repo);
		const rules = result.lint.envelope.findings
			.filter(
				(finding) =>
					finding.location.kind === 'file' &&
					finding.location.file === 'content/en/reference/wrapped.md',
			)
			.map((finding) => finding.rule);
		expect(rules).toContain('no-em-dash');
	});
});
