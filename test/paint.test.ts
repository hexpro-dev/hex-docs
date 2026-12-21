import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { Fragment, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { CONSUMER_ROOT } from '../fixtures/index.js';
import type { Block } from '../src/contracts/ast.js';
import type { Locale } from '../src/contracts/locales.js';
import type { CompiledPage } from '../src/contracts/page.js';
import type { DocsSiteConfig } from '../src/contracts/site.js';
import { NO_EMIT } from '../src/render/context.js';
import { PlainLink, renderBlocks } from '../src/render/nodes.js';
import { shellStrings } from '../src/ui/strings.js';

// A zero-dependency guard, written as .mjs like the others, typed by its own JSDoc:
// `tsconfig.test.json` sets `allowJs` so the compiler reads it, and leaves `checkJs` off
// so nothing in it is held to the compiler. Turn that flag off and this import is an
// implicit `any` and the row assertions below stop being checked against anything.
import {
	CUTOUT,
	FRAGMENTS,
	POSITIONED_MIN_COLUMN_PX,
	PROBES,
	declarationProblems,
	declarationsOf,
	findBrowser,
	pixelOf,
	run as runPaint,
	terminatorsOf,
	withFallbacks,
} from '../scripts/check-paint.mjs';
import type { CheckResult } from '../scripts/lib/report.mjs';
import { REPO_ROOT, goldenManifest, goldenPages } from './support/golden.js';
import { pageData, renderPage } from './support/render.js';
import { POSITIONED_MIN_COLUMN } from '../kit/src/theme/stylesheet.js';

const BROWSER = findBrowser() as string | undefined;

const STYLESHEET = (): string => readFileSync(join(REPO_ROOT, 'src', 'render', 'docs.css'), 'utf8');

/**
 * Runs the paint check against an edited copy of the stylesheet.
 *
 * The edit has to change something, and that is asserted rather than assumed: a
 * replacement whose search text stopped matching returns the stylesheet untouched, the row
 * comes back green, and a test expecting a failure then fails for a reason that names
 * nothing. That happened once already, to the alias case below, when the prose link rule
 * grew a second selector.
 */
async function paintWith(edit: (css: string) => string): Promise<CheckResult[]> {
	const original = STYLESHEET();
	const css = edit(original);
	expect(css).not.toBe(original);
	const target = mkdtempSync(join(tmpdir(), 'hexdocs-paint-'));
	try {
		const path = join(target, 'src', 'render', 'docs.css');
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, css, 'utf8');
		return (await runPaint(target)) as CheckResult[];
	} finally {
		rmSync(target, { recursive: true, force: true });
	}
}

/** The shell inset and the measure as the generator writes them, which every phone rule repeats. */
const INSET = 'var(--hx-shell-inset, clamp(1rem, 2.5vw, 2rem))';
const MEASURE = 'var(--hx-measure, 42rem)';

/** Replaces text that must occur exactly once, so a stale search string fails here by name. */
function once(css: string, from: string, to: string): string {
	expect({ from, occurrences: css.split(from).length - 1 }).toEqual({ from, occurrences: 1 });
	return css.replace(from, to);
}

describe('the probe markup is the markup the renderer emits', () => {
	// A layout probe that runs against hand-written markup checks the stylesheet against
	// markup nobody ships the day the renderer changes shape. These tie the two together
	// without a browser, so the tie holds on a machine that skips the paint row.
	const context = {
		locale: 'en' as const,
		shell: shellStrings('en'),
		contentLocale: 'en' as const,
		address: { basePath: '/fixture-app/docs', locale: 'en' as const },
		bundleBase: '/_docs/fixture-app/1.1.0',
		Link: PlainLink,
		emit: NO_EMIT,
	};
	const blocks = (nodes: Block[]): string =>
		renderToStaticMarkup(createElement(Fragment, null, renderBlocks(nodes, context)));
	const text = (value: string) => ({ type: 'text' as const, value });
	const image = (alt: string, width: number, height: number, src = 'assets/0000.png') => ({
		type: 'image' as const,
		src,
		alt,
		width,
		height,
	});

	test('a task list, with a plain item before the task items', () => {
		expect(
			blocks([
				{
					type: 'list',
					style: 'bullet',
					tight: true,
					children: [
						{
							type: 'listItem',
							children: [{ type: 'paragraph', children: [text('An NTAG 213 tag')] }],
						},
						{
							type: 'listItem',
							checked: true,
							children: [
								{
									type: 'paragraph',
									children: [text('An iPhone 7 or later running iOS 16 or newer')],
								},
							],
						},
						{
							type: 'listItem',
							checked: false,
							children: [{ type: 'paragraph', children: [text('A case thinner than 3 mm')] }],
						},
					],
				},
			]),
		).toBe(FRAGMENTS.taskList);
	});

	test('an image in a paragraph, and an image in a figure', () => {
		expect(
			blocks([
				{
					type: 'paragraph',
					children: [
						text('The Scan sheet shows '),
						image('the radio badge', 16, 16),
						text(' in its top corner.'),
					],
				},
			]),
		).toBe(FRAGMENTS.inlineImage);
		expect(
			blocks([
				{
					type: 'figure',
					image: image('The Scan sheet', 320, 180),
					caption: [text('The Scan sheet, open')],
				},
			]),
		).toBe(FRAGMENTS.figure);
	});

	test('a diagram drawn past the measure, and one narrower than it', () => {
		expect(
			blocks([
				{
					type: 'figure',
					kind: 'diagram',
					image: image('The field around a phone, drawn to scale', 1344, 640, 'assets/0001.svg'),
					caption: [text('How far the field reaches')],
				},
			]),
		).toBe(FRAGMENTS.diagram);
		expect(
			blocks([
				{
					type: 'figure',
					kind: 'diagram',
					image: image('A tag antenna and its chip', 480, 240, 'assets/0002.svg'),
					caption: [text('A tag, opened')],
				},
			]),
		).toBe(FRAGMENTS.narrowDiagram);
	});

	test('figures beside the text, and the list beside a start figure', () => {
		expect(
			blocks([
				{
					type: 'figure',
					kind: 'figure-start',
					image: image('The Scan sheet, waiting for a tag', 256, 320, 'assets/0003.png'),
					caption: [text('The Scan sheet, waiting')],
				},
			]),
		).toBe(FRAGMENTS.figureStart);
		expect(
			blocks([
				{
					type: 'figure',
					kind: 'figure-end',
					image: image('A round sticker tag', 512, 384, 'assets/0004.png'),
				},
			]),
		).toBe(FRAGMENTS.figureEnd);
		const item = (value: string) => ({
			type: 'listItem' as const,
			children: [{ type: 'paragraph' as const, children: [text(value)] }],
		});
		expect(
			blocks([
				{
					type: 'list',
					style: 'bullet',
					tight: true,
					children: [
						item('A tag reads through a case up to about 3 mm thick.'),
						item(
							'A tag that has not answered within two seconds needs moving rather than pressing harder.',
						),
					],
				},
			]),
		).toBe(FRAGMENTS.besideList);
	});

	test("the cutout is the corpus's own, with the outline its page compiles to", () => {
		// The probe measures text against the outline the compiler really writes for the key
		// fob, so the constant has to be that outline, and the fragment has to be what the
		// renderer makes of it.
		const page = goldenPages().find(
			(entry) => entry.locale === 'en' && entry.slug === 'guide/tag-shapes',
		)?.page;
		const cutout = page?.body.find(
			(block) => block.type === 'figure' && block.kind === 'cutout-end',
		) as Extract<Block, { type: 'figure' }> | undefined;
		expect(cutout?.outline).toEqual(CUTOUT);
		expect({ width: cutout?.image.width, height: cutout?.image.height }).toEqual({
			width: 512,
			height: 640,
		});
		expect(
			blocks([
				{
					type: 'figure',
					kind: 'cutout-end',
					image: image(
						'A blue plastic key fob with a steel ring through the hole at its top',
						512,
						640,
						'assets/0005.png',
					),
					outline: CUTOUT as { from: number; bands: [number, number][] },
				},
			]),
		).toBe(FRAGMENTS.cutout);
		// And the width figures start floating at is the generator's, in pixels at 16px a rem.
		expect(`${POSITIONED_MIN_COLUMN_PX / 16}rem`).toBe(POSITIONED_MIN_COLUMN);
	});

	test('an identifier too wide for a phone, in a sentence and in a table cell', () => {
		const token = {
			type: 'inlineCode' as const,
			value: 'kSecAttrAccessibleWhenUnlockedThisDeviceOnly',
		};
		expect(
			blocks([
				{
					type: 'paragraph',
					children: [
						text('The store writes each credential with '),
						token,
						text(' so it never leaves the phone.'),
					],
				},
			]),
		).toBe(FRAGMENTS.longToken);
		expect(
			blocks([
				{
					type: 'table',
					align: [null, null],
					header: [
						{ type: 'tableCell', children: [text('Chip')] },
						{ type: 'tableCell', children: [text('Attribute')] },
					],
					rows: [
						[
							{ type: 'tableCell', children: [text('NTAG 424 DNA')] },
							{ type: 'tableCell', children: [token] },
						],
					],
				},
			]),
		).toBe(FRAGMENTS.tokenTable);
	});

	test('a fence on a page an Arabic reader is served in English', () => {
		// The probe reads where the copy button lands in a bar that stays left to right, which
		// only says something if this is the markup the renderer emits: the label in its own
		// span with the mark on it, and nothing on the button. `test/render/code.test.tsx` holds
		// the same pair from the renderer's side; this is what ties the probe to it.
		const fallback = {
			...context,
			locale: 'ar' as const,
			shell: shellStrings('ar'),
			address: { basePath: '/fixture-app/docs', locale: 'ar' as const },
		};
		expect(
			renderToStaticMarkup(
				createElement(
					Fragment,
					null,
					renderBlocks(
						[
							{
								type: 'code',
								highlighted: false,
								showLineNumbers: false,
								lines: [{ tokens: [{ text: 'let session = NFCNDEFReaderSession()' }] }],
							},
						],
						fallback,
					),
				),
			),
		).toBe(FRAGMENTS.fallbackFence);
	});

	test('a partial status mark in a sentence', () => {
		expect(
			blocks([
				{
					type: 'paragraph',
					children: [
						text('Writing an NTAG424 DNA is '),
						{ type: 'status', value: 'partial' },
						text(' on iOS 18.2.'),
					],
				},
			]),
		).toBe(FRAGMENTS.status);
	});

	test('a table whose last cell folds a note behind a :more', () => {
		expect(
			blocks([
				{
					type: 'table',
					align: [null, null],
					header: [
						{ type: 'tableCell', children: [text('Chip')] },
						{ type: 'tableCell', children: [text('Notes')] },
					],
					rows: [
						[
							{ type: 'tableCell', children: [text('NTAG213')] },
							{
								type: 'tableCell',
								children: [
									text('144 bytes. '),
									{
										type: 'more',
										children: [
											text(
												'Write protection confirmed on real tags after the September 2026 rework; read protection has not been run on the reworked code.',
											),
										],
									},
								],
							},
						],
					],
				},
			]),
		).toBe(FRAGMENTS.moreTable);
	});

	test('the skip link, and every class any probe selects on, appear in rendered pages', async () => {
		const site = JSON.parse(
			readFileSync(join(CONSUMER_ROOT, 'fixture-app.docs.json'), 'utf8'),
		) as DocsSiteConfig;
		const manifest = goldenManifest();
		const pages = new Map(
			goldenPages().map((entry) => [`${entry.locale}/${entry.slug}`, entry.page]),
		);
		const load = (locale: Locale, slug: string): CompiledPage | undefined =>
			pages.get(`${locale}/${slug}`);
		// The first scan guide carries the task list, the figures, the breadcrumb and the edit
		// link; the French architecture page is an English fallback, which is what renders a
		// banner, and it carries the fences; the chip matrix carries the status marks.
		const rendered = [
			// With a licence, which is what draws the licence line, as `docsServer` adds it.
			renderPage({
				...(await pageData({ manifest, site, locale: 'en', slug: 'guide/first-tag', load })),
				licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
			}),
			renderPage(
				await pageData({ manifest, site, locale: 'fr', slug: 'developer/architecture', load }),
			),
			renderPage(
				await pageData({ manifest, site, locale: 'ar', slug: 'reference/chip-support', load }),
			),
		].join('\n');
		expect(rendered).toContain(FRAGMENTS.skip);

		const emitted = new Set(
			[...rendered.matchAll(/class="([^"]*)"/g)].flatMap((match) =>
				(match[1] as string).split(/\s+/),
			),
		);
		const probed = new Set(
			(PROBES as { body: string }[]).flatMap((probe) =>
				[...probe.body.matchAll(/class="([^"]*)"/g)].flatMap((match) =>
					(match[1] as string).split(/\s+/).filter((name) => name.startsWith('hx-')),
				),
			),
		);
		expect(probed.size).toBeGreaterThan(30);
		expect([...probed].filter((name) => !emitted.has(name))).toEqual([]);
	});
});

describe('finding a browser', () => {
	test('honours an explicit path', () => {
		process.env.HEXDOCS_CHROME = '/definitely/not/here';
		try {
			// An explicit path that does not exist is not a reason to go looking elsewhere.
			// Somebody who set the variable meant that browser, and silently using a
			// different one would make the row report on something they did not ask for.
			expect(findBrowser()).toBeUndefined();
		} finally {
			delete process.env.HEXDOCS_CHROME;
		}
	});

	test('finds one on this machine, or says so', () => {
		// Not an assertion that a browser exists: this suite runs on machines where none
		// does, and that is the state the skip below is for.
		expect(BROWSER === undefined || BROWSER.length > 0).toBe(true);
	});
});

describe('the declarations probe, without a browser', () => {
	// The parser and the substitution run in the page through their source text, so these are
	// the same functions the probe calls, held to the inputs a stylesheet can throw at them.
	const SHEET = [
		'/* a comment carrying ; and { */',
		".a,\n.b { color: red; content: ';{}'; }",
		'@media (min-width: 1px) {',
		'\t.c { background: url(data:image/png;base64,AAAA); transition-duration: 1ms !important }',
		'}',
	].join('\n');

	test('finds every declaration, inside a media query and past a string, a comment and a data url', () => {
		expect(declarationsOf(SHEET)).toEqual([
			{ selector: '.a, .b', property: 'color', value: 'red' },
			{ selector: '.a, .b', property: 'content', value: "';{}'" },
			{ selector: '.c', property: 'background', value: 'url(data:image/png;base64,AAAA)' },
			{ selector: '.c', property: 'transition-duration', value: '1ms' },
		]);
	});

	test('counts terminators without the parser, and a last declaration with none adds to what it finds', () => {
		expect(terminatorsOf(SHEET)).toBe(3);
		expect(declarationsOf(SHEET).length).toBe(4);
		expect(terminatorsOf(STYLESHEET())).toBe(declarationsOf(STYLESHEET()).length);
	});

	test('replaces each var() and env() with its fallback, and gives up on one with none', () => {
		expect(withFallbacks('inset 2px 0 0 var(--hx-accent, #0b76d9)')).toBe('inset 2px 0 0 #0b76d9');
		expect(withFallbacks('var(--hx-font-body, var(--font-body, system-ui, sans-serif))')).toBe(
			'system-ui, sans-serif',
		);
		expect(withFallbacks('calc(var(--a, 1px) + var(--b, var(--c, 2px)))')).toBe('calc(1px + 2px)');
		expect(withFallbacks('color-mix(in srgb, var(--x, red) 12%, transparent)')).toBe(
			'color-mix(in srgb, red 12%, transparent)',
		);
		expect(withFallbacks('1px solid var(--hx-edge)')).toBeUndefined();
		expect(withFallbacks('calc(var(--a, var(--b)) * 2)')).toBeUndefined();
		// `CSS.supports` passes a value holding an `env()` just as it passes one holding a `var()`.
		expect(withFallbacks('max(4px, env(safe-area-inset-bottom, 0px))')).toBe('max(4px, 0px)');
		expect(withFallbacks('env(a, var(--b, 1px)) var(--c, env(d, 2px))')).toBe('1px 2px');
		expect(withFallbacks('max(4px, env(safe-area-inset-bottom))')).toBeUndefined();
	});

	test('a parser that missed declarations fails, and so does one that validated none', () => {
		const reading = (fields: object): string =>
			JSON.stringify({
				terminators: 3,
				found: 3,
				validated: 3,
				skipped: [],
				invalid: [],
				...fields,
			});
		expect(declarationProblems(reading({}))).toEqual([]);
		const missed = declarationProblems(reading({ terminators: 10 }));
		expect(missed.length).toBe(1);
		expect(missed[0]?.startsWith('The declaration parser found 3')).toBe(true);
		const skipped = declarationProblems(reading({ validated: 0, skipped: [{}, {}, {}] }));
		expect(skipped.length).toBe(1);
		expect(skipped[0]?.startsWith('The declarations probe validated nothing: 3 of 3')).toBe(true);
		expect(declarationProblems(undefined)[0]?.includes('not a measurement')).toBe(true);
	});

	test('reads the colour of a one-pixel PNG, and refuses anything else', () => {
		// Built here rather than taken from a browser, so the decoder is held to the format and
		// not only to what one encoder happened to write: the pixel data is split across two
		// IDAT chunks, and the filter byte is Paeth.
		const chunk = (type: string, body: Buffer): Buffer => {
			const length = Buffer.alloc(4);
			length.writeUInt32BE(body.length);
			return Buffer.concat([length, Buffer.from(type, 'latin1'), body, Buffer.alloc(4)]);
		};
		const png = (width: number, colourType: number, raw: number[]): string => {
			const header = Buffer.alloc(13);
			header.writeUInt32BE(width, 0);
			header.writeUInt32BE(1, 4);
			header[8] = 8;
			header[9] = colourType;
			const data = deflateSync(Buffer.from(raw));
			const half = Math.floor(data.length / 2);
			return Buffer.concat([
				Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
				chunk('IHDR', header),
				chunk('IDAT', data.subarray(0, half)),
				chunk('IDAT', data.subarray(half)),
				chunk('IEND', Buffer.alloc(0)),
			]).toString('base64');
		};
		expect(pixelOf(png(1, 2, [4, 11, 118, 217]))).toEqual([11, 118, 217]);
		expect(pixelOf(png(1, 6, [0, 240, 196, 122, 255]))).toEqual([240, 196, 122]);
		expect(() => pixelOf(png(2, 2, [0, 1, 2, 3, 4, 5, 6]))).toThrow(/one-pixel/);
	});
});

describe('when there is no browser', () => {
	test('the row is skipped, because a developer without one has not broken anything', async () => {
		process.env.HEXDOCS_CHROME = '/definitely/not/here';
		const ci = process.env.CI;
		delete process.env.CI;
		try {
			const rows = (await runPaint()) as CheckResult[];
			expect(rows.length).toBe(1);
			expect(rows[0]?.state).toBe('SKIPPED');
			// A skip carries its reason in the note rather than in a problem, which is the
			// difference between the two states: a problem is something to fix.
			expect(rows[0]?.note ?? '').toContain('HEXDOCS_CHROME');
			expect(rows[0]?.problems ?? []).toEqual([]);
		} finally {
			delete process.env.HEXDOCS_CHROME;
			if (ci !== undefined) process.env.CI = ci;
		}
	});

	test('the same state in CI is a failure, because the runner image ships one', async () => {
		// The distinction that keeps SKIPPED meaning "deliberate". A paint row that found no
		// browser on a runner means the image changed under the check, and the check that
		// catches the theming defect would otherwise go quiet without anybody noticing.
		process.env.HEXDOCS_CHROME = '/definitely/not/here';
		const ci = process.env.CI;
		process.env.CI = 'true';
		try {
			const rows = (await runPaint()) as CheckResult[];
			expect(rows[0]?.state).toBe('FAIL');
			expect(rows[0]?.problems?.[0] ?? '').toContain('broken environment');
		} finally {
			delete process.env.HEXDOCS_CHROME;
			if (ci === undefined) delete process.env.CI;
			else process.env.CI = ci;
		}
	});
});

describe.skipIf(BROWSER === undefined)('with a browser', () => {
	test('every probe resolves and the token contract holds', async () => {
		// The same work the ladder's own row does, run once here so the harness has a
		// covered failure path rather than only a green one on a runner. The ladder is the
		// gate; this is the evidence that the code behind it works when called.
		const rows = (await runPaint()) as CheckResult[];
		expect(rows.length).toBe(1);
		expect(rows[0]?.problems ?? []).toEqual([]);
		expect(rows[0]?.state).toBe('PASS');
		// A literal, so a deleted probe is a failure here rather than a smaller number on the
		// ladder, which does not fail.
		expect(rows[0]?.examined).toBe(52);
		expect(PROBES.length).toBe(52);
		expect(rows[0]?.unit).toBe('probes');
	}, 60_000);

	/**
	 * The failure path, driven against a deliberately broken stylesheet.
	 *
	 * This is how the other guards prove they can fail, and it is the only way to know that
	 * a green paint row means anything. The break is the real one: declare the chain once
	 * on the docs root and read the short name at the point of use, which is the
	 * optimisation the design pass proposed. It passes the check the token contract
	 * prescribes and fails only for a rebinding at or below the root, so a check without
	 * the descendant probe would have signed it off.
	 */
	test('an alias declared on the docs root is caught, and the message names the case', async () => {
		const rows = await paintWith((css) =>
			once(
				once(
					css,
					'.hx-root {\n\tcolor: var(--hx-ink, #f2ede6);',
					'.hx-root {\n\t--_link: var(--hx-accent-link, #5ba3f5);\n\tcolor: var(--hx-ink, #f2ede6);',
				),
				'.hx-root .hx-prose a,\n.hx-root .hx-banner a {\n\tcolor: var(--hx-accent-link, #5ba3f5);',
				'.hx-root .hx-prose a,\n.hx-root .hx-banner a {\n\tcolor: var(--_link);',
			),
		);
		expect(rows[0]?.state).toBe('FAIL');
		// Exactly one problem, and it is the descendant. The two placements the token
		// contract's own prescribed check uses still pass on the broken version, which is
		// the whole finding: a check without this probe would have signed it off.
		const problems = rows[0]?.problems ?? [];
		expect(problems.length).toBe(1);
		expect(problems[0]?.startsWith('An override on the descendant')).toBe(true);
	}, 60_000);

	/**
	 * Each layout probe, failed on purpose.
	 *
	 * Every edit puts back what the stylesheet said before step 8's fixes, or the nearest
	 * plausible wrong fix, and the problems that come back are exactly the ones naming that
	 * probe. "Exactly" is the point: a probe that only failed because a neighbour's edit
	 * broke the page too would pass here with a count check alone.
	 */
	const LAYOUT_BREAKS: {
		name: string;
		edit: (css: string) => string;
		expect: string[];
		/** Problems a wider system font adds; see the runner at the foot of this file. */
		alsoOn?: string[];
	}[] = [
		{
			name: 'a skip link hidden by moving it above the docs root',
			edit: (css) =>
				once(
					once(css, '.hx-root .hx-sr,\n.hx-root .hx-skip:not(:focus) {', '.hx-root .hx-sr {'),
					'transform: translateY(-0.5rem);',
					'transform: translateY(-120%);',
				),
			expect: ['The skip link paints'],
		},
		{
			name: 'a task paragraph left as a block',
			edit: (css) => once(css, '.hx-root .hx-task + p {\n\tdisplay: inline;\n}\n\n', ''),
			expect: ['A task list item does not read as one line'],
		},
		{
			name: 'a task item that lost the end margin its paragraph used to give',
			edit: (css) => once(css, '.hx-root li.hx-task-item {\n\tmargin-block-end: 1rem;\n}\n\n', ''),
			expect: ['A task list item does not read as one line'],
		},
		{
			name: 'an image display left to the host',
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-image {\n\tdisplay: inline-block;\n\tvertical-align: middle;\n',
					'.hx-root .hx-image {\n',
				),
			expect: ['An image in a paragraph'],
		},
		{
			name: 'a diagram left at the figure size',
			edit: (css) =>
				once(
					css,
					"\n.hx-root .hx-figure[data-figure='diagram'] {\n\tmax-inline-size: min(100%, var(--hx-measure, 42rem));\n}\n",
					'\n',
				),
			expect: ['The diagram-desktop probe', 'The diagram-rtl probe', 'The diagram-phone probe'],
		},
		{
			name: 'a diagram held to its column and not to the measure',
			// Inside the shell the article is the measure, so only the diagram rendered outside it
			// can tell the two apart.
			edit: (css) =>
				once(
					css,
					"[data-figure='diagram'] {\n\tmax-inline-size: min(100%, var(--hx-measure, 42rem));",
					"[data-figure='diagram'] {\n\tmax-inline-size: 100%;",
				),
			expect: ['The diagram-desktop probe'],
		},
		{
			name: 'a diagram stretched to fill its column',
			// The narrower diagram is the one that shows it. On a phone both already fill the
			// column, so the phone probe has nothing to see.
			edit: (css) =>
				once(
					css,
					"[data-figure='diagram'] {\n\tmax-inline-size: min(100%, var(--hx-measure, 42rem));\n}",
					"[data-figure='diagram'] {\n\tmax-inline-size: min(100%, var(--hx-measure, 42rem));\n\tinline-size: 100%;\n}",
				),
			expect: ['The diagram-desktop probe', 'The diagram-rtl probe'],
		},
		{
			name: 'a figure pushed to one side by a physical margin',
			// Centring was never measured before a figure could be narrower than its column on a
			// desktop with room either side, which is what a diagram under the measure is.
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-figure {\n\tmargin-inline: auto;',
					'.hx-root .hx-figure {\n\tmargin-left: auto;\n\tmargin-right: 0;',
				),
			// And a figure beside the text in a column too narrow to float it, where it is the
			// ordinary centred figure. On paper the print rule states its own logical margins,
			// so the print probe does not see this one.
			expect: ['The diagram-desktop probe', 'The diagram-rtl probe', 'The float-switch probe'],
		},
		{
			name: 'a figure beside the text that never floats to the end',
			// Every probe that needs a figure at the end side to float sees it go: it drops into
			// the column as a block, so it sits nowhere near the end, nothing clears it and no line
			// beside the cutout follows its outline.
			edit: (css) =>
				once(
					css,
					"[data-figure='cutout-end']) {\n\t\tfloat: inline-end;\n",
					"[data-figure='cutout-end']) {\n",
				),
			expect: [
				'The float-side-ltr probe',
				'The float-side-rtl probe',
				'The float-fallback-dir probe',
				'The float-switch probe',
				'The float-clear probe',
				'The float-contained probe',
				'The cutout-lines probe',
			],
		},
		{
			name: 'an end figure floated to the physical right',
			// Right is the end of an English line and the start of an Arabic one, so the keyword
			// is right in six languages and wrong in the seventh, and only the Arabic probe sees it.
			edit: (css) =>
				once(
					css,
					"[data-figure='cutout-end']) {\n\t\tfloat: inline-end;",
					"[data-figure='cutout-end']) {\n\t\tfloat: right;",
				),
			expect: ['The float-side-rtl probe'],
		},
		{
			name: "a side chosen by the root's direction rather than the article's",
			// The physical float with its mirror keyed to the docs root, which is right for an
			// Arabic page and wrong for the English fallback an Arabic shell serves: there the
			// article runs left to right and its end is on the right.
			edit: (css) =>
				`${once(
					css,
					"[data-figure='cutout-end']) {\n\t\tfloat: inline-end;",
					"[data-figure='cutout-end']) {\n\t\tfloat: right;",
				)}\n@container hx-prose (min-width: 40rem) {\n\t.hx-root[dir='rtl'] .hx-prose > .hx-figure[data-figure='figure-end'] {\n\t\tfloat: left;\n\t}\n}\n`,
			expect: ['The float-fallback-dir probe'],
		},
		{
			name: 'figures floating in a column too narrow for text beside them',
			edit: (css) =>
				once(
					css,
					'@container hx-prose (min-width: 40rem) {',
					'@container hx-prose (min-width: 30rem) {',
				),
			expect: ['The float-switch probe'],
		},
		{
			name: 'a heading and a table beside a figure rather than below it',
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-prose[data-positioned] > :not(p, .hx-list) {\n\tclear: both;\n}\n',
					'',
				),
			expect: ['The float-clear probe'],
		},
		{
			name: 'a list beside a start figure with its markers under the picture',
			edit: (css) =>
				once(
					css,
					"\t.hx-root .hx-prose > .hx-figure[data-figure='figure-start'] ~ .hx-list {\n\t\tdisplay: flow-root;\n\t\tmargin-block-end: 0;\n\t}\n",
					'',
				),
			expect: ['The float-list probe'],
		},
		{
			name: 'a float hanging out of the end of the prose',
			// Two guards keep it in, and this takes both away. The column is a size container, and
			// a size container establishes an independent formatting context (not layout
			// containment), so it holds its floats however the clearing pseudo-element reads;
			// deleting that alone changes nothing a browser draws. Moved to the article, the
			// container still floats every figure on a page, and the column is an ordinary block
			// again, which only the pseudo-element was left to clear. The bare columns the switch
			// probe measures have no article, so it sees the move too.
			edit: (css) =>
				once(
					once(
						css,
						".hx-root .hx-prose[data-positioned]::after {\n\tcontent: '';\n\tdisplay: block;\n\tclear: both;\n}\n",
						'',
					),
					'.hx-root .hx-prose[data-positioned] {\n\tcontainer: hx-prose / inline-size;\n}',
					'.hx-root .hx-article:has(> .hx-prose[data-positioned]) {\n\tcontainer: hx-prose / inline-size;\n}',
				),
			expect: ['The float-switch probe', 'The float-contained probe'],
		},
		{
			name: 'a cutout with no margin round its outline',
			edit: (css) => once(css, '\t\tshape-margin: 1rem;\n', ''),
			expect: ['The cutout-lines probe'],
		},
		{
			name: 'a cutout whose shape is dropped, as a strict style-src drops it',
			// The inline style is the only place the shape is, and a policy without
			// 'unsafe-inline' discards it. An important declaration in the stylesheet beats the
			// attribute the same way, which is what lets a stylesheet edit stand for the policy.
			edit: (css) =>
				`${css}\n.hx-root .hx-prose > .hx-figure[data-figure='cutout-end'] {\n\tshape-outside: none !important;\n}\n`,
			expect: ['The cutout-lines probe'],
		},
		{
			name: 'figures beside the text left floating on paper',
			edit: (css) => {
				const start = css.indexOf(
					"@media print {\n\t.hx-root .hx-prose > .hx-figure:is([data-figure='figure-start']",
				);
				expect(start).toBeGreaterThan(0);
				return css.slice(0, start) + css.slice(css.indexOf('\n}\n', start) + 3);
			},
			expect: ['The positioned-print probe'],
		},
		{
			name: 'a figure beside the text drawn at the figure size',
			edit: (css) =>
				once(
					css,
					"[data-figure='cutout-end']) {\n\tmax-inline-size: min(100%, var(--hx-float-size, 16rem));\n}\n",
					"[data-figure='cutout-end']) {\n}\n",
				),
			expect: [
				'The float-side-ltr probe',
				'The float-side-rtl probe',
				'The float-fallback-dir probe',
				'The float-switch probe',
				'The cutout-lines probe',
			],
		},
		{
			name: 'a shell with no inset of its own',
			edit: (css) =>
				once(css, '\tpadding-inline: var(--hx-shell-inset, clamp(1rem, 2.5vw, 2rem));\n}', '}'),
			// The phone bar pulls out of the layout's inset by exactly that inset and pads back in,
			// so with no inset to pull out of it runs past both edges and its Pages link ends on
			// the edge of the screen. That is the same defect seen from the bar, not a neighbour's,
			// and the three token probes see the page it leaves 16px wider than the screen. They
			// see the page and not the identifier: with no inset the column is the whole screen,
			// which is wider than the token, so it is the bar hanging over the edge they report.
			expect: [
				'The gutter-phone probe',
				'The gutter-desktop probe',
				'The phone-targets probe',
				'The phone-token probe found the page',
				'The phone-token-rtl probe found the page',
				'The phone-token-narrow probe found the page',
			],
		},
		{
			name: 'a shell sized to the viewport, which a padded host scrolls sideways',
			edit: (css) =>
				once(
					css,
					'\tmargin-inline: auto;\n\tpadding-inline:',
					'\tmargin-inline: auto;\n\tinline-size: 100vw;\n\tpadding-inline:',
				),
			expect: ['The gutter-padded-host probe'],
		},
		{
			name: 'a list marker left to the host',
			edit: (css) => once(css, '.hx-root ol.hx-list {\n\tlist-style-type: decimal;\n}\n\n', ''),
			expect: ['A host base layer changed the number:'],
		},
		{
			name: 'the tree list shown while its disclosure is closed',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-tree-disclosure:not([open]) + .hx-tree-list {\n\t\tdisplay: none;\n\t}\n\n',
					'',
				),
			expect: ['The phone-reading probe'],
		},
		{
			name: 'a bar that scrolls away with the article',
			edit: (css) => once(css, '\t\tposition: sticky;\n\t\tinset-block-end: 0;\n', ''),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'an outline panel left at its static position',
			edit: (css) => once(css, '\t\tinset-block-end: 100%;\n', ''),
			expect: ['The phone-foot probe'],
		},
		{
			name: "an outline panel with no end border over the bar's top rule",
			edit: (css) =>
				once(
					css,
					'\t\tborder-block: 1px solid var(--hx-edge, #2a2621);\n',
					'\t\tborder-block-start: 1px solid var(--hx-edge, #2a2621);\n',
				),
			expect: ["The phone-foot probe found the open outline's end border 0px wide"],
		},
		{
			name: "an outline panel whose end border is not the rule's colour",
			edit: (css) =>
				once(
					css,
					'\t\tborder-block: 1px solid var(--hx-edge, #2a2621);\n',
					'\t\tborder-block: 1px solid var(--hx-control, #78716c);\n',
				),
			expect: ["The phone-foot probe found the open outline's end border in"],
		},
		{
			// The edges meet exactly at a device pixel ratio of 1 and snap apart at 1.5, 1.75 and
			// 2.625, where a row of the article showed between the panel and the bar.
			name: "an outline panel one pixel higher, meeting the rule's outer edge rather than lying on it",
			edit: (css) =>
				once(css, '\t\tinset-block-end: 100%;\n', '\t\tinset-block-end: calc(100% + 1px);\n'),
			expect: ["The phone-foot probe found the open outline's bottom edge 0px below the bar's top"],
		},
		{
			name: 'an outline panel that does not span the bar',
			edit: (css) =>
				once(
					css,
					'\t\tinset-block-end: 100%;\n\t\tinset-inline: 0;\n',
					'\t\tinset-block-end: 100%;\n',
				),
			expect: ['The phone-foot probe found the open outline from'],
		},
		{
			name: 'a bar label that is small and dim before it has anything to say',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-toc-summary:has(.hx-toc-here:empty) .hx-toc-summary-label {\n\t\tcolor: var(--hx-ink, #f2ede6);\n\t\tfont-size: 0.9375rem;\n\t\tline-height: 1.4;\n\t}\n\n',
					'',
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'rows under the 44px floor',
			edit: (css) =>
				once(
					css,
					'\t\tmin-block-size: 2.75rem;\n\t\tpadding-block: 0.5rem;\n',
					'\t\tpadding-block: 0.5rem;\n',
				),
			expect: ['The phone-targets probe'],
		},
		{
			name: 'a Pages chip that states no display of its own at phone width',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-tree-summary {\n\t\tdisplay: flex;\n',
					'\t.hx-root .hx-tree-summary {\n',
				),
			// A chip that is not displayed is also missing from the tablet's row, and has no
			// chevron for either chevron probe to find: one defect seen from four probes.
			expect: [
				'The phone-targets probe',
				'The phone-tablet probe',
				"The phone-chevrons probe found the Pages chip's chevron not drawn",
				"The phone-forced probe found the Pages chip's chevron not drawn",
			],
		},
		{
			name: 'a bar link that stays hidden at phone width',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-foot-pages {\n\t\tdisplay: flex;\n',
					'\t.hx-root .hx-foot-pages {\n',
				),
			// The tablet probe sees the same hidden link as a bar that no longer reaches the column's end.
			expect: ['The phone-targets probe', 'The phone-tablet probe'],
		},
		{
			name: 'a bar that bleeds to the edge and never pads back in',
			edit: (css) =>
				once(
					css,
					`\t\tpadding-inline: max(${INSET}, calc((100% - ${MEASURE}) / 2 + ${INSET}));\n\t\tpadding-block-end:`,
					'\t\tpadding-block-end:',
				),
			// The tablet probe sees the same missing padding as a label and a link outside the column.
			expect: ['The phone-targets probe', 'The phone-tablet probe'],
		},
		{
			name: 'a layout that is a plain block, so the tree margin collapses out past the docs root',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-layout {\n\t\tdisplay: flow-root;\n',
					'\t.hx-root .hx-layout {\n\t\tdisplay: block;\n',
				),
			expect: ['The phone-reading probe'],
		},
		{
			name: 'disclosures that stay hidden at phone width',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-tree-disclosure,\n\t.hx-root .hx-toc-disclosure {\n\t\tdisplay: block;\n\t}\n\n',
					'',
				),
			// Both chips gone, seen from the row at 768px and from both chevron probes as well.
			expect: [
				'The phone-targets probe',
				'The phone-tablet probe',
				'The phone-chevrons probe',
				'The phone-forced probe',
			],
		},
		{
			name: 'a bar summary padded at its start, so the label sits inside the column',
			edit: (css) =>
				once(
					css,
					'\t\tpadding-block: 0.375rem;\n\t\tpadding-inline-end: 0.5rem;\n',
					'\t\tpadding-block: 0.375rem;\n\t\tpadding-inline: 0.5rem;\n',
				),
			expect: ['The phone-tablet probe'],
		},
		{
			name: 'a Pages link minimum wider than any label, so a wider label is never measured',
			// 12rem, not a value just above the Arabic label's width: how wide that word lays
			// out is the platform's answer (it is 100px at the font this was written against
			// and wider on the Linux CI image), and a minimum chosen against one of them
			// leaves the arm asleep on the other. The problem line quotes both widths, so the
			// prefix stops before them.
			edit: (css) => once(css, '\t\tmin-inline-size: 5rem;\n', '\t\tmin-inline-size: 12rem;\n'),
			expect: ['The phone-tablet probe found a Pages link'],
		},
		{
			name: 'a bar padded to the shell inset, which a wide Pages label pushes past the column',
			edit: (css) =>
				once(
					css,
					`\t\tpadding-inline: max(${INSET}, calc((100% - ${MEASURE}) / 2 + ${INSET}));\n`,
					`\t\tpadding-inline: ${INSET};\n`,
				),
			expect: ['The phone-tablet probe'],
		},
		{
			name: 'a caption line that makes the bar grow when a heading is named',
			edit: (css) =>
				once(
					css,
					'\t\tfont-size: 0.75rem;\n\t\tline-height: 1.25;\n',
					'\t\tfont-size: 0.75rem;\n\t\tline-height: 1.3;\n',
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'a bar with no room under its controls for the focus ring',
			edit: (css) =>
				once(
					css,
					'\t\tpadding-block-end: max(4px, env(safe-area-inset-bottom, 0px));\n',
					'\t\tpadding-block-end: env(safe-area-inset-bottom, 0px);\n',
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'both panels with no height cap',
			edit: (css) =>
				once(
					once(
						css,
						'\t\tposition: relative;\n\t\tmax-block-size: 60svh;\n',
						'\t\tposition: relative;\n',
					),
					'\t\tmargin: 0;\n\t\tmax-block-size: 60svh;\n',
					'\t\tmargin: 0;\n',
				),
			expect: ['The phone-reading probe', 'The phone-foot probe'],
		},
		{
			name: 'a tree panel with no height cap',
			edit: (css) =>
				once(
					css,
					'\t\tposition: relative;\n\t\tmax-block-size: 60svh;\n',
					'\t\tposition: relative;\n',
				),
			expect: ['The phone-reading probe'],
		},
		{
			name: 'a tree panel capped with nothing to scroll it',
			edit: (css) =>
				once(
					css,
					'\t\toverflow-y: auto;\n\t\toverscroll-behavior: contain;\n\t\tpadding: 0.5rem;\n',
					'\t\toverscroll-behavior: contain;\n\t\tpadding: 0.5rem;\n',
				),
			expect: ['The phone-reading probe'],
		},
		{
			name: 'an outline panel with no height cap',
			edit: (css) => once(css, '\t\tmargin: 0;\n\t\tmax-block-size: 60svh;\n', '\t\tmargin: 0;\n'),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'an outline panel capped with nothing to scroll it',
			edit: (css) =>
				once(
					css,
					'\t\toverflow-y: auto;\n\t\toverscroll-behavior: contain;\n\t\tpadding-block: 0.5rem;\n',
					'\t\toverscroll-behavior: contain;\n\t\tpadding-block: 0.5rem;\n',
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: "a tree panel that is not its rows' offset parent",
			edit: (css) =>
				once(
					css,
					'\t\tposition: relative;\n\t\tmax-block-size: 60svh;\n',
					'\t\tmax-block-size: 60svh;\n',
				),
			expect: ['The phone-reading probe'],
		},
		{
			name: 'a Pages link with no height of its own, on a page with no outline',
			edit: (css) => once(css, '\t\tmin-block-size: 3rem;\n\t\tmargin: 0;\n', '\t\tmargin: 0;\n'),
			expect: ['The phone-targets probe'],
		},
		{
			name: 'a Pages link centred in the bar on a page with no outline',
			edit: (css) =>
				once(css, `\t.hx-root .hx-foot-pages:only-child {\n\t\tflex: 0 1 ${MEASURE};\n\t}\n\n`, ''),
			expect: ['The phone-targets probe'],
		},
		{
			name: 'a heading line that cannot shrink, under the Pages link',
			edit: (css) =>
				once(
					css,
					'\t\tflex: 1 1 auto;\n\t\tmin-inline-size: 0;\n\t}\n\n\t.hx-root .hx-toc-summary-label',
					'\t\tflex: 1 1 auto;\n\t}\n\n\t.hx-root .hx-toc-summary-label',
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'a heading line clipped with no ellipsis',
			edit: (css) =>
				once(
					css,
					'\t\tdisplay: block;\n\t\toverflow: hidden;\n\t\ttext-overflow: ellipsis;\n',
					'\t\tdisplay: block;\n\t\toverflow: hidden;\n',
				),
			expect: ['The phone-foot probe found a long heading cut off with text-overflow'],
		},
		{
			name: 'a heading line that is never clipped',
			edit: (css) =>
				once(
					css,
					'\t\tdisplay: block;\n\t\toverflow: hidden;\n\t\ttext-overflow: ellipsis;\n',
					'\t\tdisplay: block;\n\t\ttext-overflow: ellipsis;\n',
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'a bar with no ground of its own',
			edit: (css) =>
				once(
					css,
					'\t\tpadding-block-end: max(4px, env(safe-area-inset-bottom, 0px));\n\t\tbackground: var(--hx-surface, #171512);\n',
					'\t\tpadding-block-end: max(4px, env(safe-area-inset-bottom, 0px));\n',
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'an outline panel with no ground of its own',
			edit: (css) =>
				once(
					css,
					`\t\tpadding-inline: max(${INSET}, calc((100% - ${MEASURE}) / 2));\n\t\tbackground: var(--hx-surface, #171512);\n`,
					`\t\tpadding-inline: max(${INSET}, calc((100% - ${MEASURE}) / 2));\n`,
				),
			expect: ['The phone-foot probe'],
		},
		{
			name: 'a bar Pages link that leaves its colour to the browser',
			edit: (css) =>
				once(css, '\t\tborder: 0;\n\t\tcolor: var(--hx-ink, #f2ede6);\n', '\t\tborder: 0;\n'),
			expect: ['The phone-bare probe'],
		},
		{
			name: 'a bar Pages link in the faint colour',
			edit: (css) =>
				once(
					css,
					'\t\tborder: 0;\n\t\tcolor: var(--hx-ink, #f2ede6);\n',
					'\t\tborder: 0;\n\t\tcolor: var(--hx-faint, #6f675d);\n',
				),
			expect: ['The phone-bare probe'],
		},
		{
			name: 'a bar Pages link that leaves its underline to the browser',
			edit: (css) =>
				once(css, '\t\tfont-weight: 600;\n\t\ttext-decoration: none;\n', '\t\tfont-weight: 600;\n'),
			expect: ['The phone-bare probe'],
		},
		{
			name: 'a top row that is not a flex row',
			edit: (css) =>
				once(css, '\t\tdisplay: flex;\n\t\tflex-wrap: wrap;\n', '\t\tflex-wrap: wrap;\n'),
			expect: ['The phone-targets probe'],
		},
		{
			name: 'a Pages chip that takes a line of its own',
			edit: (css) =>
				once(css, '\t.hx-root .hx-tree > .hx-tree-disclosure {\n\t\tflex: 0 0 auto;\n\t}\n\n', ''),
			expect: ['The phone-targets probe'],
		},
		{
			name: 'a tree list that does not take a line of its own',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-tree > * {\n\t\tflex: 0 0 100%;\n\t\tmin-inline-size: 0;\n\t}\n\n',
					'',
				),
			expect: ['The phone-targets probe'],
		},
		{
			name: 'a top row as wide as the layout rather than the column',
			edit: (css) =>
				once(css, `\t\tgap: 0.5rem;\n\t\tmax-inline-size: ${MEASURE};\n`, '\t\tgap: 0.5rem;\n'),
			expect: ['The phone-tablet probe'],
		},
		{
			name: 'a bar that does not bleed to the edges',
			edit: (css) =>
				once(
					css,
					`\t\tz-index: 2;\n\t\tmargin-inline: calc(-1 * ${INSET});\n`,
					'\t\tz-index: 2;\n',
				),
			expect: ['The phone-tablet probe'],
		},
		{
			name: 'an identifier with no break opportunity in it, which is how it shipped',
			edit: (css) =>
				once(
					css,
					'\tline-height: var(--hx-leading, 1.7);\n\toverflow-wrap: break-word;\n',
					'\tline-height: var(--hx-leading, 1.7);\n',
				),
			// One defect at three widths and in two directions. The right-to-left probe reports
			// the box and the ink and not the page, because that is the case scrollWidth cannot
			// see: the overflow runs off the leading edge, which the root's scrollable region
			// does not extend to.
			expect: [
				'The phone-token probe',
				'The phone-token-rtl probe',
				'The phone-token-narrow probe',
			],
		},
		{
			name: 'the line breaker scoped back to inline code, which is where it started',
			// The narrower version of the same rule, and the reason it moved to the root. It
			// fixes the identifier an author wrapped in backticks and nothing else: the title,
			// the heading and the pager title on the same page keep running off the screen.
			edit: (css) =>
				once(
					once(
						css,
						'\tline-height: var(--hx-leading, 1.7);\n\toverflow-wrap: break-word;\n',
						'\tline-height: var(--hx-leading, 1.7);\n',
					),
					'\tunicode-bidi: isolate;\n',
					'\tunicode-bidi: isolate;\n\toverflow-wrap: break-word;\n',
				),
			expect: [
				'The phone-token probe found .hx-pager-title',
				'The phone-token-rtl probe found .hx-pager-title',
				'The phone-token-narrow probe found .hx-pager-title',
			],
		},
		{
			name: 'a pager link held at the width of its own content',
			// A flex item's automatic minimum size is its content's, so the link keeps its own
			// width however willing the text inside it is to break. It is the one holder the
			// inherited property cannot reach on its own.
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-pager a {\n\tdisplay: block;\n\tmin-inline-size: 0;\n',
					'.hx-root .hx-pager a {\n\tdisplay: block;\n',
				),
			expect: [
				'The phone-token probe found .hx-next',
				'The phone-token-rtl probe found .hx-next',
				'The phone-token-narrow probe found .hx-next',
			],
		},
		{
			name: 'a break opportunity that counts towards the minimum content width',
			// `anywhere` fixes the paragraph and looks identical there. The table is the only
			// place the two differ: the cell's minimum becomes one character wide, so the column
			// collapses into a stack of fragments instead of leaving the table to its scroller.
			edit: (css) => once(css, 'overflow-wrap: break-word;', 'overflow-wrap: anywhere;'),
			expect: [
				'The phone-token probe found a table no wider than its scroller',
				'The phone-token-rtl probe found a table no wider than its scroller',
				'The phone-token-narrow probe found a table no wider than its scroller',
			],
		},
		{
			name: 'the line breaker let loose on the prose as well',
			// The wrong fix that is a one-word edit away from the right one: it breaks the
			// identifier and it breaks every ordinary word at the edge of a line with it, and on
			// a narrow phone that is three words in one paragraph.
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-prose p,\n',
					'.hx-root .hx-prose {\n\tword-break: break-all;\n}\n\n.hx-root .hx-prose p,\n',
				),
			expect: [
				'The phone-token probe found an ordinary prose word split down the middle',
				'The phone-token-rtl probe found an ordinary prose word split down the middle',
				'The phone-token-narrow probe found an ordinary prose word split down the middle',
			],
		},
		{
			name: 'a fence made to wrap rather than keep its own sideways scroller',
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-pre {\n\tmargin: 0;',
					'.hx-root .hx-pre {\n\twhite-space: pre-wrap;\n\tmargin: 0;',
				),
			expect: [
				'The phone-token probe found a fence with white-space pre-wrap',
				'The phone-token-rtl probe found a fence with white-space pre-wrap',
				'The phone-token-narrow probe found a fence with white-space pre-wrap',
			],
		},
		{
			name: 'an article that is not centred at phone width',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-article {\n\t\tmargin-inline: auto;\n',
					'\t.hx-root .hx-article {\n',
				),
			expect: ['The phone-tablet probe'],
		},
		{
			name: "a search dialog held to the browser's modal width",
			edit: (css) => once(css, '\t\tmax-inline-size: none;\n', ''),
			expect: ['The phone-search probe'],
		},
		{
			name: "a search dialog left at the desktop rule's width",
			edit: (css) => once(css, `\t\tinline-size: calc(100% - 2 * ${INSET});\n`, ''),
			expect: ['The phone-search probe'],
		},
		{
			name: 'a search dialog with no phone rule, centred and capped',
			edit: (css) => {
				const start = css.indexOf(`\t.hx-search {\n\t\tinline-size: calc(100% - 2 * ${INSET});\n`);
				expect(start).toBeGreaterThan(0);
				return css.slice(0, start) + css.slice(css.indexOf('\t}\n', start) + 3);
			},
			expect: ['The phone-search probe'],
		},
		{
			name: 'the phone rules moved above the search rules they override',
			edit: (css) => {
				// The whole phone section, desktop defaults and media query together, so the only
				// thing that changes is which of the phone and search rules comes later.
				const start = css.indexOf('/*\n * The phone layout, below 60rem');
				const end = css.indexOf('\n}\n', css.indexOf('\n@media (max-width: 60rem) {\n')) + 3;
				expect(start).toBeGreaterThan(0);
				const section = css.slice(start, end);
				return once(
					css.slice(0, start) + css.slice(end),
					'\n.hx-root .hx-search-trigger {\n',
					`\n${section}\n.hx-root .hx-search-trigger {\n`,
				);
			},
			expect: ['The phone-search probe'],
		},
		{
			name: 'the desktop outline heading shown in the phone bar',
			// The growth arm cannot see this one: the heading is there before a heading is named
			// and after, so the bar is taller at rest and grows by nothing. Only the height cap does.
			edit: (css) => once(css, '\t.hx-root .hx-toc-heading {\n\t\tdisplay: none;\n\t}\n\n', ''),
			expect: ['The phone-foot probe found the bar'],
		},
		{
			name: 'a focus ring taken away',
			// Deleting the shared rule is not this break: the browser's own `:focus-visible` ring is
			// `outline: auto`, so the probe still reads a ring drawn and the row stays green.
			edit: (css) =>
				once(
					css,
					'.hx-root :focus-visible {\n\toutline: 2px solid var(--hx-accent, #0b76d9);',
					'.hx-root :focus-visible {\n\toutline: none;',
				),
			expect: ['The phone-foot probe found a focused control on the bar with no focus ring drawn'],
		},
		{
			name: 'chevrons with no paint of their own',
			edit: (css) =>
				once(
					css,
					'\t\tblock-size: 0.5rem;\n\t\tbackground: var(--hx-dim, #a89f93);\n',
					'\t\tblock-size: 0.5rem;\n',
				),
			expect: ['The phone-chevrons probe'],
		},
		{
			name: 'chevrons that are solid boxes rather than a V',
			edit: (css) =>
				once(css, '\t\tclip-path: polygon(0 0, 16% 0, 50% 62%, 84% 0, 100% 0, 50% 100%);\n', ''),
			expect: ['The phone-chevrons probe'],
		},
		{
			name: 'a bar chevron that points away from the outline it opens',
			edit: (css) =>
				once(
					css,
					'\t.hx-root .hx-tree-disclosure[open] > .hx-tree-summary::after,\n\t.hx-root .hx-toc-summary::after {\n\t\ttransform: rotate(180deg);\n\t}\n\n',
					'',
				),
			expect: ["The phone-chevrons probe found the bar's chevron reading"],
		},
		{
			name: 'a chevron with no content',
			// Blamed on the forced palette until the probes checked a chevron was drawn at all.
			edit: (css) => once(css, "\t\tcontent: '';\n\t\tflex: none;", '\t\tflex: none;'),
			expect: [
				"The phone-chevrons probe found the Pages chip's chevron not drawn",
				"The phone-forced probe found the Pages chip's chevron not drawn",
			],
		},
		{
			name: 'chevrons left to a forced palette',
			edit: (css) => {
				const head = '\n@media (forced-colors: active) {\n';
				const start = css.indexOf(head);
				expect(start).toBeGreaterThan(0);
				return css.slice(0, start + 1) + css.slice(css.indexOf('\n}\n', start) + 3);
			},
			expect: ['The phone-forced probe'],
		},
		{
			name: 'a folded note left visible with script',
			edit: (css) =>
				once(
					css,
					'\n\t.hx-root .hx-more:not([data-open]) .hx-more-body {\n\t\tdisplay: none;\n\t}\n}',
					'\n}',
				),
			expect: ['The more-folded probe'],
		},
		{
			name: 'a preview left to the user agent popover rule',
			edit: (css) => {
				const head = '.hx-root .hx-more:not([data-open]) .hx-more-body:popover-open {\n';
				const start = css.indexOf(head);
				expect(start).toBeGreaterThan(0);
				return css.slice(0, start) + css.slice(css.indexOf('\n}\n', start) + 3);
			},
			// The base page opens the same preview bare and hosted, and with no rule of its own
			// the two disagree about every property the preflight resets.
			expect: [
				'The more-preview probe',
				'A host base layer changed the more preview margin:',
				'A host base layer changed the more preview padding:',
				'A host base layer changed the more preview border:',
			],
		},
		{
			name: 'a mark border left to the host',
			edit: (css) => once(css, '\tborder: 1.5px solid currentColor;\n', ''),
			expect: ['A host base layer changed the more mark border:'],
		},
		{
			name: 'a mark shown where no script can run it',
			edit: (css) => once(css, '.hx-root .hx-more-mark {\n\tdisplay: none;\n}\n\n', ''),
			expect: ['The more-noscript probe'],
		},
		{
			name: 'a printed page that keeps its notes folded',
			edit: (css) => {
				const head = '\n@media print {\n\t.hx-root .hx-more-mark';
				const start = css.indexOf(head);
				expect(start).toBeGreaterThan(0);
				return css.slice(0, start + 1) + css.slice(css.indexOf('\n}\n', start) + 3);
			},
			// Both print probes: the server's markup and the hydrated page each print through it.
			expect: ['The more-print-hydrated probe', 'The more-print probe'],
		},
		{
			name: "a closed preview left to the user agent's popover rule",
			edit: (css) => {
				const head = '.hx-root .hx-more-body:not(:popover-open) {\n';
				const start = css.indexOf(head);
				expect(start).toBeGreaterThan(0);
				return css.slice(0, start) + css.slice(css.indexOf('\n}\n', start) + 3);
			},
			expect: ['The more-print-hydrated probe'],
		},
		{
			name: 'a hydrated mark shown only by the scripting query',
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-more[data-ready] .hx-more-mark {\n\tdisplay: inline-flex;\n}\n\n',
					'',
				),
			expect: ['The more-ready probe'],
		},
		{
			name: 'an Arabic mark drawn with the Latin question mark',
			edit: (css) =>
				once(
					css,
					".hx-root .hx-more-mark:lang(ar)::before,\n.hx-root .hx-more-mark:lang(ur)::before {\n\tcontent: '\\61F';\n}\n\n",
					'',
				),
			expect: ['The more-arabic probe'],
		},
	];

	/**
	 * The declarations probe and the direction probes, failed on purpose.
	 *
	 * One mutation per rule, each chosen so exactly one probe can see it, and then the defect
	 * as it shipped, which four probes see at once. The fallback typo is the case that proves
	 * the substitution is real: `CSS.supports` answers true for any value holding a `var()`,
	 * so a probe that passed values through unchanged would accept `#2a262` and every other
	 * typo inside a token chain.
	 */
	const DIRECTION_BREAKS: {
		name: string;
		edit: (css: string) => string;
		expect: string[];
		alsoOn?: string[];
	}[] = [
		{
			name: 'a logical keyword a property does not have',
			edit: (css) =>
				once(
					css,
					'\ttext-align: end;\n\tuser-select: none;',
					'\ttext-align: inline-end;\n\tuser-select: none;',
				),
			expect: [
				'A declaration the browser does not accept: `.hx-root .hx-line-number` declares `text-align: inline-end`.',
			],
		},
		{
			name: 'a typo inside a token fallback',
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-step {\n\tborder-inline-start: 2px solid var(--hx-edge, #2a2621);',
					'.hx-root .hx-step {\n\tborder-inline-start: 2px solid var(--hx-edge, #2a262);',
				),
			expect: [
				'A declaration the browser does not accept: `.hx-root .hx-step` declares `border-inline-start: 2px solid var(--hx-edge, #2a262)`, tested as `2px solid #2a262`',
			],
		},
		{
			// Chrome defines the safe-area insets, so the page paints the defined value and no layout
			// probe can see a typo in the fallback. Only the substitution can.
			name: 'a typo inside an env() fallback',
			edit: (css) =>
				once(
					css,
					'padding-block-end: max(4px, env(safe-area-inset-bottom, 0px));',
					'padding-block-end: max(4px, env(safe-area-inset-bottom, 0pz));',
				),
			expect: [
				'A declaration the browser does not accept: `.hx-root .hx-foot` declares `padding-block-end: max(4px, env(safe-area-inset-bottom, 0pz))`, tested as `max(4px, 0pz)`',
			],
		},
		{
			name: 'a partial mark with no right-to-left mirror',
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-status-half:dir(rtl) { background: linear-gradient(to left, currentColor 50%, transparent 50%); }\n',
					'',
				),
			expect: [
				'The partial status mark in the sides-rtl probe is filled on the left half, where its inline-start half is the right.',
			],
		},
		{
			name: 'a partial mark mirrored on the docs root rather than on the mark',
			edit: (css) =>
				once(css, '.hx-root .hx-status-half:dir(rtl) {', '.hx-root:dir(rtl) .hx-status-half {'),
			expect: [
				'The partial status mark in the sides-fallback probe is filled on the right half, where its inline-start half is the left.',
			],
		},
		{
			name: 'a current-item bar with no right-to-left mirror',
			edit: (css) =>
				once(
					css,
					".hx-root [aria-current='page']:dir(rtl),\n.hx-root [aria-current='true']:dir(rtl) {\n\tbox-shadow: inset -2px 0 0 var(--hx-accent, #0b76d9);\n}\n",
					'',
				),
			expect: [
				'The current-item bar in the sides-rtl probe belongs on the right edge, and it is on the left edge of the tree link and the left edge of the table of contents link.',
			],
		},
		{
			name: 'a current-item bar on the right in both directions',
			edit: (css) =>
				once(
					css,
					'\tcolor: var(--hx-accent-link, #5ba3f5);\n\tbox-shadow: inset 2px 0 0',
					'\tcolor: var(--hx-accent-link, #5ba3f5);\n\tbox-shadow: inset -2px 0 0',
				),
			expect: [
				'The current-item bar in the sides-ltr probe belongs on the left edge, and it is on the right edge of the tree link and the right edge of the table of contents link.',
			],
		},
		{
			name: 'a notice whose direction the stylesheet decides instead of the shell',
			// The shell puts `dir="rtl"` on the notice because the words in it are the reader's.
			// A rule that states a direction on the same element takes it back, and the sentence
			// runs as English again with its full stop before its first word.
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-banner {\n\tbackground:',
					'.hx-root .hx-banner {\n\tdirection: ltr;\n\tbackground:',
				),
			expect: ['The fallback-interface probe found the notice laid out ltr inside it'],
		},
		{
			name: "a copy button whose direction is its own rather than its bar's",
			// The defect the mark moved off the button for, reproduced from the stylesheet side.
			// `.hx-copy` is a flex item in a bar that stays left to right, so the auto margin
			// pushes it to the bar's end; flip which inline side the margin is on and it lands at
			// the start, which is exactly what `dir="rtl"` on the button itself did.
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-copy {\n\tmargin-inline-start: auto;',
					'.hx-root .hx-copy {\n\tmargin-inline-end: auto;',
				),
			expect: ['The fallback-interface probe found the copy button'],
		},
		{
			name: 'a pager whose Next link is placed with physical properties',
			// Logical spellings are what make the pager mirror once it carries the reader's
			// direction, and nothing else measures that. The physical pair looks identical in
			// six languages and puts Next on the wrong side of the seventh.
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-next {\n\tmargin-inline-start: auto;\n\ttext-align: end;\n}',
					'.hx-root .hx-next {\n\tmargin-left: auto;\n\ttext-align: right;\n}',
				),
			expect: ["The fallback-interface probe found the pager's Next link"],
		},
		{
			name: 'the partial mark as it shipped, with a gradient direction no engine parses',
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-status-half { background: linear-gradient(to right, currentColor 50%, transparent 50%); }\n.hx-root .hx-status-half:dir(rtl) { background: linear-gradient(to left, currentColor 50%, transparent 50%); }',
					'.hx-root .hx-status-half { background: linear-gradient(to inline-end, currentColor 50%, transparent 50%); }',
				),
			expect: [
				'A declaration the browser does not accept: `.hx-root .hx-status-half` declares `background: linear-gradient(to inline-end, currentColor 50%, transparent 50%)`.',
				'The partial status mark in the sides-rtl probe computes background-image none',
				'The partial status mark in the sides-fallback probe computes background-image none',
				'The partial status mark in the sides-ltr probe computes background-image none',
			],
		},
		{
			name: 'a caption set to the left, which is the end of an Arabic line',
			// A caption is left to its start, and in Arabic the start is the right. The physical
			// keyword looks identical in six languages, and the seventh shows it only where a
			// caption is shorter than its figure, which both diagrams' captions are.
			edit: (css) =>
				once(
					css,
					'.hx-root .hx-figure figcaption {\n\tcolor:',
					'.hx-root .hx-figure figcaption {\n\ttext-align: left;\n\tcolor:',
				),
			expect: ["The diagram-rtl probe found the diagram's caption below the image true"],
		},
	];

	test('a forced palette probe run with no forced palette says it examined nothing', async () => {
		// The one arm a stylesheet edit cannot reach: whether the page was under a forced palette
		// at all is the harness's doing, so the harness is what is taken away.
		const probe = (PROBES as { id: string; media?: unknown }[]).find(
			(entry) => entry.id === 'phone-forced',
		);
		const media = probe?.media;
		expect(media).toBeDefined();
		if (probe === undefined) return;
		delete probe.media;
		try {
			const rows = (await runPaint()) as CheckResult[];
			expect(rows[0]?.state).toBe('FAIL');
			const problems = rows[0]?.problems ?? [];
			expect(problems).toHaveLength(1);
			expect(
				problems[0]?.startsWith(
					'The phone-forced probe found a page that was not under a forced palette',
				),
			).toBe(true);
		} finally {
			probe.media = media;
		}
	}, 60_000);

	/*
	 * Every mutation names the problems it must produce, in order, and the run may produce no
	 * others. The count is asserted as well as the prefixes, because a mutation that trips a
	 * second probe is a probe reading something it was not written to read.
	 *
	 * `alsoOn` widens that to a list a wider system font may add. It exists because these
	 * probes run on two platforms: a page that overflows by a few pixels at one width on macOS
	 * overflows at every width on the Linux image, and the runner's platform is not the
	 * property under test. Nothing uses it today, because the fixture's token was widened past
	 * any font instead, which is the better answer where it is available. An entry with no
	 * `alsoOn` is held to its exact list.
	 */
	test.each([...LAYOUT_BREAKS, ...DIRECTION_BREAKS])(
		'$name is caught, and only the probes that can see it fail',
		async (entry) => {
			const rows = await paintWith(entry.edit);
			expect(rows[0]?.state).toBe('FAIL');
			const problems = rows[0]?.problems ?? [];
			const allowed = [...entry.expect, ...(entry.alsoOn ?? [])];
			entry.expect.forEach((prefix, index) => {
				expect(problems[index]?.startsWith(prefix)).toBe(true);
			});
			problems.forEach((problem) => {
				expect(allowed.some((prefix) => problem.startsWith(prefix))).toBe(true);
			});
			if (entry.alsoOn === undefined) {
				expect({ problems, count: problems.length }).toMatchObject({ count: entry.expect.length });
			} else {
				expect(problems.length).toBeGreaterThanOrEqual(entry.expect.length);
				expect(problems.length).toBeLessThanOrEqual(allowed.length);
			}
		},
		60_000,
	);
});
