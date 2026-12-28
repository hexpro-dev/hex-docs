/**
 * `docsServer`, over the fixture bundle held in memory the way a consumer's globs hold it.
 *
 * The router table in `router.test.ts` proves which module an address reaches. This file
 * is about what the module answers: every refusal, every header, the fallback per page,
 * the language each body is served in, and every defensive arm, because `src/site/**` is
 * held to 100% of lines and a defensive arm nobody drives is a branch that has never been
 * seen to work.
 */

import { beforeAll, describe, expect, test } from 'vitest';

import { FIXTURE_LOCALES } from '../../fixtures/corpus.js';
import { AST_VERSION } from '../../src/contracts/ast.js';

import { TRANSLATION_STATES, type TranslationState } from '../../src/contracts/frontmatter.js';
import { LOCALES, type Locale } from '../../src/contracts/locales.js';
import {
	RAW_ASSET_LINK,
	RAW_PAGE_LINK,
	type BundleManifest,
	type PageLocaleRecord,
	type PageRecord,
} from '../../src/contracts/manifest.js';
import type { CompiledPage } from '../../src/contracts/page.js';
import type { DocsSiteConfig } from '../../src/contracts/site.js';
import { etagOf } from '../../src/site/machine.js';
import { docsRoute, indexableLanguages } from '../../src/site/route.js';
import { docsMachineUrls, docsServer, type DocsSources } from '../../src/site/serve.js';
import {
	fixtureBundle,
	fixtureSite,
	fixtureSources,
	globKey,
	languageSweep,
	type FixtureBundle,
} from '../support/bundle.js';

let bundle: FixtureBundle;
let site: DocsSiteConfig;
let sources: DocsSources;

beforeAll(() => {
	bundle = fixtureBundle();
	site = fixtureSite(bundle);
	sources = fixtureSources(bundle, site);
}, 60_000);

const url = (path: string): URL => new URL(path, 'http://docs.test');

/** What a thrown value was, so a refusal is asserted by status rather than by `toThrow`. */
async function thrown(promise: Promise<unknown>): Promise<Response> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof Response) return error;
		throw error;
	}
	throw new Error('expected a thrown Response, and the promise resolved');
}

/** The sources with one manifest swapped, for the refusal cases. */
/**
 * A stored raw object as the site serves it at `requested`'s address.
 *
 * Written out here rather than borrowed from `serve.ts`, so a substitution that drifted
 * would disagree with this spelling instead of agreeing with itself.
 */
function servedAt(object: string, requested: Locale): string {
	const stored = bundle.objects.get(object) as string;
	const prefix = requested === 'en' ? '' : `/${requested}`;
	const label = site.versions.find((entry) => entry.default === true)?.label;
	return stored
		.replaceAll('](hexdocs:page/', `](${prefix}/fixture-app/docs/`)
		.replaceAll('](hexdocs:asset/', `](/_docs/fixture-app/${label}/assets/`);
}

function withManifest(manifest: unknown): DocsSources {
	return { ...sources, manifests: { [globKey(site, 'manifest.json')]: manifest } };
}

/** A manifest whose bundle carries no translation in one locale, kept consistent. */
function withoutLocale(manifest: BundleManifest, locale: Locale): BundleManifest {
	const pages: Record<string, PageRecord> = {};
	for (const [slug, record] of Object.entries(manifest.pages)) {
		const locales = { ...record.locales };
		delete locales[locale];
		pages[slug] = { ...record, locales };
	}
	const drop = <T>(record: Partial<Record<Locale, T>>): Partial<Record<Locale, T>> => {
		const copy = { ...record };
		delete copy[locale];
		return copy;
	};
	return {
		...manifest,
		locales: manifest.locales.filter((one) => one !== locale),
		pages,
		search: drop(manifest.search),
		llms: drop(manifest.llms),
		coverage: drop(manifest.coverage),
		counts: { ...manifest.counts, locales: manifest.locales.length - 1 },
	};
}

describe('page()', () => {
	test('serves a page with its seo answer, its data and the site theme class', async () => {
		const loaded = await docsServer(sources).page(url('/fixture-app/docs/guide/first-tag'));
		expect(loaded.seo).toEqual({ indexable: true, languages: [...FIXTURE_LOCALES] });
		expect(loaded.data.page.slug).toBe('guide/first-tag');
		expect(loaded.data.bundleBase).toBe(`/_docs/fixture-app/${site.versions[0]?.label}`);
		expect(loaded.themeClass).toBe('app-fixture');
	});

	test('omits the theme class when the config has none', async () => {
		const plain = { ...site, themeClass: undefined };
		delete plain.themeClass;
		const loaded = await docsServer({ ...sources, configs: [plain] }).page(
			url('/fixture-app/docs'),
		);
		expect('themeClass' in loaded).toBe(false);
	});

	test('serves the English payload at a language with no translation, not indexable', async () => {
		const loaded = await docsServer(sources).page(
			url('/fr/fixture-app/docs/developer/architecture'),
		);
		expect(loaded.data.page.locale).toBe('en');
		expect(loaded.data.notice).toEqual({ state: 'fallback', requested: 'fr' });
		expect(loaded.seo).toEqual({ indexable: false, languages: ['en'] });
	});

	test('answers every other spelling of an address with a 301 to the canonical one, query kept', async () => {
		// React Router answers every one of these from the same row, so the loader is the only
		// thing that can tell a duplicate from the address. They used to be served `noindex`.
		const server = docsServer(sources);
		const spellings: [string, string][] = [
			['/fixture-app/docs/guide/', '/fixture-app/docs/guide'],
			['/fixture-app/docs/guide//', '/fixture-app/docs/guide'],
			['/Fixture-App/docs/guide?x=1', '/fixture-app/docs/guide?x=1'],
			['/fixture-app/docs/gu%69de', '/fixture-app/docs/guide'],
			['/ja/fixture-app/docs/guide/', '/ja/fixture-app/docs/guide'],
			['/JA/Fixture-App/docs', '/ja/fixture-app/docs'],
			['/fixture-app/docs/', '/fixture-app/docs'],
		];
		for (const [path, location] of spellings) {
			const response = await thrown(server.page(url(path)));
			expect({ path, status: response.status, location: response.headers.get('Location') }).toEqual(
				{
					path,
					status: 301,
					location,
				},
			);
		}
		const exact = await server.page(url('/fixture-app/docs/guide'));
		expect([exact.seo.indexable, exact.data.page.slug]).toEqual([true, 'guide/index']);
	});

	test('throws a 404 for an address the table does not know', async () => {
		const server = docsServer(sources);
		for (const path of [
			'/fixture-app/docs/typo',
			'/',
			'/banana/fixture-app/docs/guide',
			'/zh-hans/fixture-app/docs/guide',
			'/pt_br/fixture-app/docs/guide',
			'/fil/fixture-app/docs/guide',
			// Spellings that mean a language and are not its address: only another casing of the
			// prefix is corrected.
			'/zh-tw/fixture-app/docs/guide',
			'/iw/fixture-app/docs/guide',
			'/no/fixture-app/docs/guide',
			'/ja/fixture-app/docs/typo',
			'/fixture-app/docs/%E0%A4%A',
		]) {
			const response = await thrown(server.page(url(path)));
			expect({ path, status: response.status }).toEqual({ path, status: 404 });
		}
	});

	test('throws a 301 to the bare path for /en and to the canonical casing, query kept', async () => {
		const server = docsServer(sources);
		const cases: [string, string][] = [
			['/en/fixture-app/docs/guide?x=1', '/fixture-app/docs/guide?x=1'],
			['/EN/fixture-app/docs', '/fixture-app/docs'],
			['/en', '/'],
			['/pt-br/fixture-app/docs/guide?x=1', '/pt-BR/fixture-app/docs/guide?x=1'],
			['/JA', '/ja'],
			// An address the table does not know keeps its rest as it came, and the router's own
			// 404 answers the next hop.
			['/JA/fixture-app/docs/typo', '/ja/fixture-app/docs/typo'],
		];
		for (const [path, location] of cases) {
			const response = await thrown(server.page(url(path)));
			expect({ path, status: response.status, location: response.headers.get('Location') }).toEqual(
				{ path, status: 301, location },
			);
		}
	});

	test('throws a 301 from a redirect source to its target, in the requested language', async () => {
		const server = docsServer(sources);
		const bare = await thrown(server.page(url('/fixture-app/docs/first-tag?ref=a')));
		expect([bare.status, bare.headers.get('Location')]).toEqual([
			301,
			'/fixture-app/docs/guide/first-tag?ref=a',
		]);
		const japanese = await thrown(server.page(url('/ja/fixture-app/docs/first-tag')));
		expect(japanese.headers.get('Location')).toBe('/ja/fixture-app/docs/guide/first-tag');
	});

	test('a redirect the manifest carries for a slug the config still lists as a page is followed', async () => {
		// A config written before the rename, so the router has a page row for the old name.
		const stale = { ...site, pages: [...site.pages, 'first-tag'], redirects: {} };
		const response = await thrown(
			docsServer({ ...sources, configs: [stale] }).page(url('/fixture-app/docs/first-tag?q=1')),
		);
		expect([response.status, response.headers.get('Location')]).toEqual([
			301,
			'/fixture-app/docs/guide/first-tag?q=1',
		]);
	});

	test('a page the config lists and the bundle lacks is a 404, not a 500', async () => {
		const ahead = { ...site, pages: [...site.pages, 'guide/ghost'] };
		const response = await thrown(
			docsServer({ ...sources, configs: [ahead] }).page(url('/fixture-app/docs/guide/ghost')),
		);
		expect(response.status).toBe(404);
	});

	test('a payload the glob does not have, or cannot load, or that is not a page, is a 500', async () => {
		const key = globKey(site, 'pages/en/guide/first-tag.json');
		const missing = { ...sources.pages };
		delete missing[key];
		const variants: [string, DocsSources['pages']][] = [
			['missing', missing],
			[
				'rejected',
				{
					...sources.pages,
					[key]: async () => {
						throw new Error('chunk gone');
					},
				},
			],
			['not a page', { ...sources.pages, [key]: async () => ({ slug: 'x' }) }],
			[
				'another ast',
				{
					...sources.pages,
					[key]: async () => ({
						...((await sources.pages[key]?.()) as object),
						ast: AST_VERSION + 1,
					}),
				},
			],
		];
		for (const [name, pages] of variants) {
			const response = await thrown(
				docsServer({ ...sources, pages }).page(url('/fixture-app/docs/guide/first-tag')),
			);
			const body = await response.text();
			expect({ name, status: response.status, names: body.includes('hexdocs prefetch') }).toEqual({
				name,
				status: 500,
				names: true,
			});
		}
	});
});

describe('a bundle that cannot be served', () => {
	/** Every refusal, by what makes it and a phrase only its message carries. */
	const refusals = (): [string, DocsSources, string][] => {
		const manifest = bundle.manifest;
		const noDefault = {
			...site,
			versions: site.versions.map((entry) => ({ ...entry, default: undefined })),
		} as DocsSiteConfig;
		return [
			['no manifest at all', { ...sources, manifests: {} }, 'manifest.json was found'],
			[
				'objects and no manifest',
				{ ...sources, manifests: { '../docs/manifest.json': manifest } },
				'manifest.json was found',
			],
			['a manifest that is a string', withManifest('manifest'), 'is not an object'],
			['a manifest that is null', withManifest(null), 'is not an object'],
			['an empty object', withManifest({}), 'manifest version is undefined'],
			['another ast major', withManifest({ ...manifest, ast: AST_VERSION + 1 }), 'ast-2'],
			[
				'another project',
				withManifest({ ...manifest, project: 'other-app' }),
				'project "other-app"',
			],
			[
				'another commit',
				withManifest({ ...manifest, commit: 'f'.repeat(40) }),
				`the label names ${manifest.commit}`,
			],
			[
				'identity and nothing else',
				withManifest({
					manifest: 1,
					ast: AST_VERSION,
					project: manifest.project,
					commit: manifest.commit,
				}),
				'not shaped like a manifest',
			],
			[
				'a count that does not recount',
				withManifest({ ...manifest, counts: { ...manifest.counts, pages: 1 } }),
				'counts.pages is 1',
			],
			['no default version', { ...sources, configs: [noDefault] }, 'has no default version'],
		];
	};

	test('is a 500 naming hexdocs prefetch from page(), resource() and sitemap(), never a throw of anything else', async () => {
		let checked = 0;
		for (const [name, broken, phrase] of refusals()) {
			const server = docsServer(broken);
			const page = await thrown(server.page(url('/fixture-app/docs/guide/first-tag')));
			const resource = await server.resource(url('/fixture-app/docs/llms.txt'));
			let sitemap: unknown;
			try {
				server.sitemap();
			} catch (error) {
				sitemap = error;
			}
			for (const [where, response] of [
				['page', page],
				['resource', resource],
				['sitemap', sitemap as Response],
			] as const) {
				expect(response, `${name}: ${where} did not refuse with a Response`).toBeInstanceOf(
					Response,
				);
				const body = await response.text();
				expect({
					name,
					where,
					status: response.status,
					type: response.headers.get('Content-Type'),
					phrase: body.includes(phrase),
					prefetch: body.includes('hexdocs prefetch'),
				}).toEqual({
					name,
					where,
					status: 500,
					type: 'text/plain; charset=utf-8',
					phrase: true,
					prefetch: true,
				});
			}
			checked += 1;
		}
		expect(checked).toBe(refusals().length);
	});

	test('is checked once per site, however many requests ask', async () => {
		let reads = 0;
		const counted = new Proxy(bundle.manifest, {
			get(target, key, receiver) {
				if (key === 'pages') reads += 1;
				return Reflect.get(target, key, receiver);
			},
		});
		const server = docsServer(withManifest(counted));
		await server.page(url('/fixture-app/docs'));
		const afterFirst = reads;
		await server.page(url('/fixture-app/docs'));
		await server.resource(url('/fixture-app/docs/llms.txt'));
		server.sitemap();
		// The later requests read `pages` for their own answers and never re-run the whole
		// shape check, which reads it once per page record and more.
		expect(afterFirst).toBeGreaterThan(5);
		expect(reads - afterFirst).toBeLessThan(afterFirst);
	});

	test('a config that cannot be routed is a 500 from every method, not a throw at construction', async () => {
		const bad = { ...site, pages: ['Guide/First-Tag'] };
		const server = docsServer({ ...sources, configs: [bad] });
		const page = await thrown(server.page(url('/fixture-app/docs')));
		const resource = await server.resource(url('/fixture-app/docs/llms.txt'));
		let sitemap: unknown;
		try {
			server.sitemap();
		} catch (error) {
			sitemap = error;
		}
		for (const response of [page, resource, sitemap as Response]) {
			expect(response.status).toBe(500);
			expect(await response.text()).toMatch(/cannot be routed.*docsHref/);
		}
	});

	test('glob keys that name no bundle are ignored rather than misread', async () => {
		const noisy: DocsSources = {
			...sources,
			manifests: {
				...sources.manifests,
				'../docs/_bundles/fixture-app/manifest.json': {},
				'elsewhere.json': {},
			},
			pages: { ...sources.pages, '../docs/stray.json': async () => ({}) },
			text: { ...sources.text, '../docs/_bundles/x.txt': async () => 'x' },
		};
		const server = docsServer(noisy);
		expect((await server.page(url('/fixture-app/docs'))).data.page.slug).toBe('index');
		expect((await server.resource(url('/fixture-app/docs/llms.txt'))).status).toBe(200);
	});
});

describe('resource()', () => {
	test('serves llms.txt as plain text with the machine headers and the served language', async () => {
		const response = await docsServer(sources).resource(url('/fixture-app/docs/llms.txt'));
		expect(response.status).toBe(200);
		expect(Object.fromEntries(response.headers)).toEqual({
			'content-type': 'text/plain; charset=utf-8',
			'x-content-type-options': 'nosniff',
			'x-robots-tag': 'noindex',
			'content-language': 'en',
			'content-signal': 'search=yes, ai-input=yes, ai-train=yes',
			'cache-control': 'public, max-age=3600',
			etag: expect.stringMatching(/^"[0-9a-f]{32}"$/),
		});
		expect(await response.text()).toBe(bundle.objects.get('llms/en.txt'));
	});

	test("serves a language's own llms.txt, and the source one for a language the bundle lacks", async () => {
		const japanese = await docsServer(sources).resource(url('/ja/fixture-app/docs/llms.txt'));
		expect(japanese.headers.get('Content-Language')).toBe('ja');
		expect(await japanese.text()).toBe(bundle.objects.get('llms/ja.txt'));

		const thin = docsServer(withManifest(withoutLocale(bundle.manifest, 'fr')));
		const french = await thin.resource(url('/fr/fixture-app/docs/llms.txt'));
		expect(french.status).toBe(200);
		expect(french.headers.get('Content-Language')).toBe('en');
		expect(await french.text()).toBe(bundle.objects.get('llms/en.txt'));
	});

	test('serves raw markdown at both mounts, falling back per page, with the served language', async () => {
		const server = docsServer(sources);
		const cases: [string, Locale, string][] = [
			['/fixture-app/docs/index.md', 'en', 'raw/en/index.md'],
			['/ja/fixture-app/docs/index.md', 'ja', 'raw/ja/index.md'],
			['/ja/fixture-app/docs/developer/architecture.md', 'en', 'raw/en/developer/architecture.md'],
			// Scaffolded: a file under a translation's name that is still English, so the
			// source file carries the same words and the right header.
			['/es/fixture-app/docs/reference/chip-support.md', 'en', 'raw/en/reference/chip-support.md'],
			['/zh/fixture-app/docs/reference/chip-support.md', 'zh', 'raw/zh/reference/chip-support.md'],
		];
		for (const [path, language, object] of cases) {
			const response = await server.resource(url(path));
			expect({
				path,
				status: response.status,
				type: response.headers.get('Content-Type'),
				language: response.headers.get('Content-Language'),
				robots: response.headers.get('X-Robots-Tag'),
				body: await response.text(),
			}).toEqual({
				path,
				status: 200,
				type: 'text/markdown; charset=utf-8',
				language,
				robots: 'noindex',
				body: servedAt(
					object,
					path.startsWith('/ja/')
						? 'ja'
						: path.startsWith('/es/')
							? 'es'
							: path.startsWith('/zh/')
								? 'zh'
								: 'en',
				),
			});
		}
		expect(bundle.manifest.pages['reference/chip-support']?.locales.es?.state).toBe('scaffolded');
	});

	test('serves llms-full.txt as every page in llmsOrder, each in its served language, one blank line apart', async () => {
		const server = docsServer(sources);
		for (const locale of ['en', 'ja', 'ar'] as const) {
			const response = await server.resource(
				url(
					locale === 'en'
						? '/fixture-app/docs/llms-full.txt'
						: `/${locale}/fixture-app/docs/llms-full.txt`,
				),
			);
			const served = new Set<Locale>();
			const expected = bundle.manifest.llmsOrder
				.map((slug) => {
					const own = bundle.manifest.pages[slug]?.locales[locale];
					const language = own !== undefined && own.state !== 'scaffolded' ? locale : 'en';
					served.add(language);
					return servedAt(`raw/${language}/${slug}.md`, locale).replace(/\n+$/, '');
				})
				.join('\n\n');
			expect(await response.text()).toBe(`${expected}\n`);
			// In LOCALES order, not in the order the pages happened to fall back.
			expect(response.headers.get('Content-Language')).toBe(
				LOCALES.filter((one) => served.has(one)).join(', '),
			);
		}
		// The hidden page is published, so it is in the full text.
		const english = await (await server.resource(url('/fixture-app/docs/llms-full.txt'))).text();
		expect(english).toContain(bundle.manifest.pages['reference/api']?.locales.en?.title);
	});

	test('serves a page in its own language when only a snippet it includes is scaffolded', async () => {
		// `servedLocale` reads the page's own state, and here the effective state gives the
		// opposite answer. Every other reader in this module reads the effective state, so a
		// change "to match" would move the served language and `Content-Language` of a real
		// translation, and the corpus could not show it: its only records whose two states
		// differ are `current` against `stale`, where both readings pick the requested locale.
		// Only `effective` moves, because `checkBundle` recounts coverage from `state` and a
		// changed `state` is a 500 on every request.
		const record = bundle.manifest.pages['index'] as PageRecord;
		const ja = record.locales.ja as PageLocaleRecord;
		expect(ja.state).toBe('current');
		const manifest: BundleManifest = {
			...bundle.manifest,
			pages: {
				...bundle.manifest.pages,
				index: {
					...record,
					locales: { ...record.locales, ja: { ...ja, effective: 'scaffolded' } },
				},
			},
		};
		const server = docsServer(withManifest(manifest));

		const raw = await server.resource(url('/ja/fixture-app/docs/index.md'));
		expect([raw.status, raw.headers.get('Content-Language')]).toEqual([200, 'ja']);
		expect(await raw.text()).toBe(servedAt('raw/ja/index.md', 'ja'));

		// `index` is first in `llmsOrder`, so the full text opens with whichever file was served.
		expect(manifest.llmsOrder[0]).toBe('index');
		const full = await (await server.resource(url('/ja/fixture-app/docs/llms-full.txt'))).text();
		expect(full.startsWith(servedAt('raw/ja/index.md', 'ja').replace(/\n+$/, ''))).toBe(true);
	});

	test('answers 404 for an address that is not a resource, and never throws', async () => {
		const server = docsServer(sources);
		for (const path of [
			'/fixture-app/docs/guide',
			'/fixture-app/docs/typo.md',
			'/banana/fixture-app/docs/llms.txt',
			'/zh-hans/fixture-app/docs/llms.txt',
			'/fixture-app/docs/first-tag.md',
		]) {
			const response = await server.resource(url(path));
			expect({
				path,
				status: response.status,
				sniff: response.headers.get('X-Content-Type-Options'),
			}).toEqual({
				path,
				status: 404,
				sniff: 'nosniff',
			});
		}
	});

	test('returns rather than throws its redirects, query kept', async () => {
		const server = docsServer(sources);
		const lower = await server.resource(url('/pt-br/fixture-app/docs/index.md?x=1'));
		expect([lower.status, lower.headers.get('Location')]).toEqual([
			301,
			'/pt-BR/fixture-app/docs/index.md?x=1',
		]);
		const english = await server.resource(url('/EN/fixture-app/docs/llms.txt'));
		expect([english.status, english.headers.get('Location')]).toEqual([
			301,
			'/fixture-app/docs/llms.txt',
		]);
		const unknown = await server.resource(url('/en/fixture-app/docs/typo.md?x=1'));
		expect([unknown.status, unknown.headers.get('Location')]).toEqual([
			301,
			'/fixture-app/docs/typo.md?x=1',
		]);
		const casing = await server.resource(url('/Fixture-App/Docs/LLMS.txt'));
		expect([casing.status, casing.headers.get('Location')]).toEqual([
			301,
			'/fixture-app/docs/llms.txt',
		]);
	});

	test('answers a trailing slash with a 301 to the slashless address, query kept, in one hop', async () => {
		// `llms.txt` links relative to its own address. Served at `llms.txt/` with a 200, every
		// link resolved one segment too deep, `llms.txt/index.md`, and 404ed.
		const server = docsServer(sources);
		const cases: [string, string][] = [
			['/fixture-app/docs/llms.txt/', '/fixture-app/docs/llms.txt'],
			['/ja/fixture-app/docs/llms.txt/?x=1', '/ja/fixture-app/docs/llms.txt?x=1'],
			['/fixture-app/docs/llms-full.txt//', '/fixture-app/docs/llms-full.txt'],
			['/ja/fixture-app/docs/guide/index.md/', '/ja/fixture-app/docs/guide/index.md'],
			// A casing redirect and the slash together are still one redirect, to the canonical.
			['/EN/fixture-app/docs/llms.txt/', '/fixture-app/docs/llms.txt'],
		];
		for (const [from, to] of cases) {
			const response = await server.resource(url(from));
			expect({ from, status: response.status, location: response.headers.get('Location') }).toEqual(
				{ from, status: 301, location: to },
			);
		}
		// And an address that is not a resource is still a 404 with the slash, not a redirect to
		// one.
		expect((await server.resource(url('/fixture-app/docs/typo.md/'))).status).toBe(404);
	});

	test('a raw page the config lists and the bundle lacks is a 404', async () => {
		const ahead = { ...site, pages: [...site.pages, 'guide/ghost'] };
		const response = await docsServer({ ...sources, configs: [ahead] }).resource(
			url('/fixture-app/docs/guide/ghost.md'),
		);
		expect(response.status).toBe(404);
	});

	test('an object the text glob lacks, cannot load, or hands over as something other than text, is a 500 naming it', async () => {
		const cases: [string, string, string][] = [
			['/fixture-app/docs/llms.txt', 'llms/en.txt', 'llms/en.txt'],
			[
				'/fixture-app/docs/guide/first-tag.md',
				'raw/en/guide/first-tag.md',
				'raw/en/guide/first-tag.md',
			],
			['/fixture-app/docs/llms-full.txt', 'raw/en/reference/api.md', 'raw/en/reference/api.md'],
		];
		for (const [path, object, named] of cases) {
			const key = globKey(site, object);
			const missing = { ...sources.text };
			delete missing[key];
			const rejecting = {
				...sources.text,
				[key]: async (): Promise<string> => {
					throw new Error('chunk gone');
				},
			};
			// What a glob written without `import: 'default'` resolves to: the module, not its text.
			const moduleObject = {
				...sources.text,
				[key]: async () => ({ default: await sources.text[key]?.() }),
			};
			for (const text of [missing, rejecting, moduleObject]) {
				const response = await docsServer({ ...sources, text }).resource(url(path));
				const body = await response.text();
				expect({ path, status: response.status, named: body.includes(named) }).toEqual({
					path,
					status: 500,
					named: true,
				});
			}
		}
	});

	test('resolves the compiler link tokens to the addresses this mount serves them at', async () => {
		// The compiler writes internal destinations as tokens because only the site knows the
		// locale prefix, the mount and the label. Planted here in one raw file so the
		// substitution is driven whatever the compiler in this tree writes.
		const key = globKey(site, 'raw/ja/guide/index.md');
		const asset = bundle.manifest.assets[0];
		const planted = [
			'# Planted',
			`See [the tag](${RAW_PAGE_LINK}guide/first-tag.md#reading) and [home](${RAW_PAGE_LINK}index.md).`,
			`![scan](${RAW_ASSET_LINK}${asset?.sha256}.${asset?.ext} "The scan sheet")`,
			'The scheme hexdocs:page/ in prose stays as it is written.',
			'',
		].join('\n');
		const server = docsServer({
			...sources,
			text: { ...sources.text, [key]: async () => planted },
		});
		const body = await (await server.resource(url('/ja/fixture-app/docs/guide/index.md'))).text();
		const label = site.versions.find((entry) => entry.default === true)?.label;
		expect(body).toBe(
			[
				'# Planted',
				'See [the tag](/ja/fixture-app/docs/guide/first-tag.md#reading) and [home](/ja/fixture-app/docs/index.md).',
				`![scan](/_docs/fixture-app/${label}/assets/${asset?.sha256}.${asset?.ext} "The scan sheet")`,
				'The scheme hexdocs:page/ in prose stays as it is written.',
				'',
			].join('\n'),
		);
		// The same substitution reaches llms-full, which is assembled from the same files.
		const full = await (await server.resource(url('/ja/fixture-app/docs/llms-full.txt'))).text();
		expect(full).toContain('[the tag](/ja/fixture-app/docs/guide/first-tag.md#reading)');
	});

	test('leaves no link token in any body it serves from the compiled bundle', async () => {
		const server = docsServer(sources);
		let served = 0;
		for (const locale of LOCALES) {
			const prefix = locale === 'en' ? '' : `/${locale}`;
			const paths = [
				`${prefix}/fixture-app/docs/llms.txt`,
				`${prefix}/fixture-app/docs/llms-full.txt`,
				...site.pages.map((slug) => `${prefix}/fixture-app/docs/${slug}.md`),
			];
			for (const path of paths) {
				const response = await server.resource(url(path));
				expect({ path, status: response.status }).toEqual({ path, status: 200 });
				expect((await response.text()).includes(`](${RAW_PAGE_LINK}`) || false).toBe(false);
				served += 1;
			}
		}
		expect(served).toBe(LOCALES.length * (site.pages.length + 2));
	});
});

describe('the languages a site serves', () => {
	// The bundle holds seven and the site publishes three of them. English is left out of the
	// answer on purpose: it is always served, and a host that forgot to say so has not
	// unpublished its own documentation.
	const languages = (project: string): readonly Locale[] => {
		expect(project).toBe('fixture-app');
		return ['ja', 'ar'];
	};
	const partial = () => docsServer({ ...sources, languages });

	test('a page in one of them is served, and in any other is a 404', async () => {
		const server = partial();
		for (const path of [
			'/fixture-app/docs',
			'/ja/fixture-app/docs',
			'/ar/fixture-app/docs/guide',
		]) {
			expect((await server.page(url(path))).data.page.project, path).toBe('fixture-app');
		}
		// French is in the bundle and German is not, and neither is published here.
		for (const path of ['/fr/fixture-app/docs', '/de/fixture-app/docs/guide']) {
			expect((await thrown(server.page(url(path)))).status, path).toBe(404);
		}
	});

	test('the machine text is a 404 as well, which no parent route would have made it', async () => {
		const server = partial();
		for (const file of ['llms.txt', 'llms-full.txt', 'index.md', 'guide/first-tag.md']) {
			const served = await server.resource(url(`/ja/fixture-app/docs/${file}`));
			expect({ file, status: served.status }).toEqual({ file, status: 200 });
			for (const locale of ['fr', 'de']) {
				const refused = await server.resource(url(`/${locale}/fixture-app/docs/${file}`));
				expect({ locale, file, status: refused.status }).toEqual({ locale, file, status: 404 });
			}
		}
	});

	test('a wrong casing is corrected for a language it serves and not for one it does not', async () => {
		// A 301 to an address that answers 404 tells a crawler the page exists.
		const server = partial();
		const known = await thrown(server.page(url('/JA/fixture-app/docs/guide')));
		expect([known.status, known.headers.get('Location')]).toEqual([
			301,
			'/ja/fixture-app/docs/guide',
		]);
		const typo = await thrown(server.page(url('/JA/fixture-app/docs/ghost')));
		expect([typo.status, typo.headers.get('Location')]).toEqual([
			301,
			'/ja/fixture-app/docs/ghost',
		]);
		for (const path of ['/FR/fixture-app/docs/guide', '/FR/fixture-app/docs/ghost', '/DE/x']) {
			expect((await thrown(server.page(url(path)))).status, path).toBe(404);
		}
	});

	test('no alternate and no sitemap row names a language it does not serve', async () => {
		const server = partial();
		const loaded = await server.page(url('/fixture-app/docs/guide/first-tag'));
		expect(loaded.seo).toEqual({ indexable: true, languages: ['en', 'ar', 'ja'] });
		const rows = server.sitemap();
		expect(rows.length).toBeGreaterThan(3);
		for (const row of rows) {
			for (const language of row.languages)
				expect(['en', 'ar', 'ja'], row.path).toContain(language);
			expect(Object.keys(row.lastmods).sort(), row.path).toEqual([...row.languages].sort());
		}
	});

	test('a language it serves and the bundle lacks is the English page under a notice', async () => {
		// What a site gets on the day it adds a language: documentation labelled before the
		// language existed still answers, says so, and stays out of the index.
		const server = docsServer({ ...sources, languages: () => ['de'] });
		const loaded = await server.page(url('/de/fixture-app/docs/guide/first-tag'));
		expect(loaded.data.page.locale).toBe('en');
		expect(loaded.data.notice).toEqual({ state: 'fallback', requested: 'de' });
		expect(loaded.seo).toEqual({ indexable: false, languages: ['en'] });
		// The word for the mount is German although the config names no German one, and the
		// group headings are the source's, marked as such.
		expect(loaded.data.navLabel).toBe('Dokumentation');
		const group = loaded.data.nav.find((node) => node.kind === 'group');
		if (group !== undefined) expect(group.labelLocale).toBe('en');
		const llms = await server.resource(url('/de/fixture-app/docs/llms.txt'));
		expect(llms.status).toBe(200);
	});
});

describe('sitemap()', () => {
	test('lists every page but the hidden ones and the redirect sources, slashless, sorted', () => {
		const rows = docsServer(sources).sitemap();
		const hidden = new Set(site.hidden ?? []);
		expect(rows.map((row) => row.path)).toEqual(
			site.pages
				.filter((slug) => !hidden.has(slug))
				.map((slug) =>
					slug === 'index'
						? '/fixture-app/docs'
						: `/fixture-app/docs/${slug.replace(/\/?index$/, '')}`,
				)
				.sort(),
		);
		expect(rows.some((row) => row.path.endsWith('/api'))).toBe(false);
		expect(rows.some((row) => row.path.endsWith('first-tag') && !row.path.includes('guide'))).toBe(
			false,
		);
	});

	test('names each page in exactly the languages it is indexable in', () => {
		const rows = docsServer(sources).sitemap();
		for (const row of rows) {
			const slug =
				site.pages.find(
					(one) =>
						(one === 'index'
							? '/fixture-app/docs'
							: `/fixture-app/docs/${one.replace(/\/?index$/, '')}`) === row.path,
				) ?? '';
			expect({ path: row.path, languages: row.languages }).toEqual({
				path: row.path,
				languages: indexableLanguages(bundle.manifest.pages[slug] as PageRecord),
			});
		}
		// The page the corpus built for this: Spanish exists and is scaffolded, so it is out.
		const chip = rows.find((row) => row.path === '/fixture-app/docs/reference/chip-support');
		expect(chip?.languages).toEqual(['en', 'zh', 'ar', 'ja']);
	});

	test('weights the home above a section root above a leaf', () => {
		const rows = new Map(
			docsServer(sources)
				.sitemap()
				.map((row) => [row.path, row]),
		);
		expect(rows.get('/fixture-app/docs')?.priority).toBe('0.8');
		expect(rows.get('/fixture-app/docs/guide')?.priority).toBe('0.7');
		expect(rows.get('/fixture-app/docs/guide/first-tag')?.priority).toBe('0.6');
		expect([...rows.values()].every((row) => row.changefreq === 'monthly')).toBe(true);
	});

	test('a config with neither list, as sync writes it when there is nothing to list, hides and redirects nothing', async () => {
		// `hexdocs sync` omits both keys rather than writing empty ones.
		const bare = { ...site };
		delete bare.hidden;
		delete bare.redirects;
		const server = docsServer({ ...sources, configs: [bare] });
		expect(server.sitemap().map((row) => row.path)).toContain('/fixture-app/docs/reference/api');
		const retired = await thrown(server.page(url('/fixture-app/docs/first-tag')));
		expect(retired.status).toBe(404);
	});

	test('skips a page the config lists and the bundle lacks, which page() would 404', () => {
		const ahead = { ...site, pages: [...site.pages, 'guide/ghost'] };
		const rows = docsServer({ ...sources, configs: [ahead] }).sitemap();
		expect(rows.some((row) => row.path.endsWith('ghost'))).toBe(false);
	});

	test('covers every configured site', () => {
		const second = { ...site, basePath: '/second-app/docs' };
		const rows = docsServer({ ...sources, configs: [site, second] }).sitemap();
		expect(rows.filter((row) => row.path.startsWith('/second-app/')).length).toBe(
			rows.filter((row) => row.path.startsWith('/fixture-app/')).length,
		);
	});
});

describe('the languages a page names agree with the pages that are indexable', () => {
	test('for every page in every locale, a locale is named exactly when its page is served indexable', async () => {
		// Swept, with no pair picked by hand, because a hand-picked pair is how the scaffolded
		// Spanish chip matrix would have been named as an alternate while serving noindex.
		const swept = await languageSweep(docsServer(sources), site);
		for (const address of swept) {
			expect(address).toEqual({ ...address, named: address.indexable });
		}
		// The pair the corpus built for this, named: Spanish exists and is scaffolded.
		expect(
			swept.find((address) => address.slug === 'reference/chip-support' && address.locale === 'es'),
		).toMatchObject({ indexable: false, named: false });
		expect(swept.length).toBe(site.pages.length * LOCALES.length);
		// Both answers occur, or the agreement above is between two constants.
		const excluded = swept.filter((address) => !address.indexable).length;
		expect(excluded).toBeGreaterThan(0);
		expect(excluded).toBeLessThan(swept.length);
	});

	test('names them in LOCALES order whatever order the record keys are in', () => {
		const record = bundle.manifest.pages['index'] as PageRecord;
		const reversed = Object.fromEntries(Object.entries(record.locales).reverse());
		expect(Object.keys(reversed)[0]).not.toBe('en');
		expect(indexableLanguages({ ...record, locales: reversed })).toEqual(
			LOCALES.filter((locale) => record.locales[locale] !== undefined),
		);
	});

	test('agree for every own and effective state the compiler can write, through the route', async () => {
		// Every pair, over one record, rather than the pairs a corpus happens to hold. The sweep
		// above cannot tell a reader of `effective` from a reader of `state` on this corpus, and
		// neither can the perturbed sweep in `divergence.test.ts` tell apart a reader that
		// honours `effective` only when `state` is `current`: that one names a stale page that
		// includes a scaffolded snippet as an alternate while the page is served `noindex`.
		//
		// Worst last, as the compiler reduces them. It writes `effective` only when it is worse
		// than the page's own state, because it is the worst of the page and what it includes,
		// so a better one is not a pair any bundle carries. `source` is the source locale's own
		// state and never a translation's.
		const WORST_LAST = ['source', 'current', 'stale', 'scaffolded', 'missing'] as const;
		expect([...WORST_LAST].sort()).toEqual([...TRANSLATION_STATES].sort());

		const slug = 'index';
		const record = bundle.manifest.pages[slug] as PageRecord;
		const { effective: _corpus, ...ja } = record.locales.ja as PageLocaleRecord;
		const payload = (locale: Locale, state: TranslationState): CompiledPage => {
			const page = JSON.parse(bundle.objects.get(`pages/${locale}/${slug}.json`) as string);
			return { ...page, translation: { ...page.translation, state } } as CompiledPage;
		};

		const answers = new Set<boolean>();
		let pairs = 0;
		for (const [at, own] of WORST_LAST.entries()) {
			if (own === 'source') continue;
			for (const effective of [undefined, ...WORST_LAST.slice(at + 1)]) {
				const entry: PageLocaleRecord = {
					...ja,
					state: own,
					...(effective === undefined ? {} : { effective }),
				};
				const manifest: BundleManifest = {
					...bundle.manifest,
					pages: {
						...bundle.manifest.pages,
						[slug]: { ...record, locales: { ...record.locales, ja: entry } },
					},
				};
				// The payload a bundle carries for whichever locale is served, whose state is that
				// locale's effective state, which is what the compiler writes into it.
				const result = await docsRoute({
					manifest,
					site,
					locale: 'ja',
					slug,
					bundleBase: '/_docs/fixture-app/1.1.0',
					load: async (served) => {
						const stored = manifest.pages[slug]?.locales[served] as PageLocaleRecord;
						return payload(served, stored.effective ?? stored.state);
					},
				});
				if (!result.ok) throw new Error(`docsRoute refused ${own}/${effective}: ${result.reason}`);
				expect({
					own,
					effective,
					named: result.seo.languages.includes('ja'),
					served: result.data.page.locale,
				}).toEqual({
					own,
					effective,
					named: result.seo.indexable,
					served: own === 'scaffolded' ? 'en' : 'ja',
				});
				answers.add(result.seo.indexable);
				pairs += 1;
			}
		}
		// `current`, `stale`, `scaffolded` and `missing`, each with no effective state and with
		// every worse one.
		expect(pairs).toBe(4 + 3 + 2 + 1);
		expect([...answers].sort()).toEqual([false, true]);
	});
});

describe('what the host passes', () => {
	const ORIGIN = 'https://docs.example';
	const LICENCE = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
	const FACTS = {
		name: 'Fixture App',
		description: 'Reads and rewrites NFC tags on an iPhone.',
		publisher: { name: 'Example', url: 'https://example.com' },
		platforms: [{ name: 'iPhone', minimumOs: 'iOS 17' }],
		pricing: { model: 'Free' },
		status: 'released' as const,
		productUrl: 'https://example.com/fixture',
	};
	const withOptions = () => docsServer({ ...sources, origin: ORIGIN, licence: LICENCE });
	const request = (path: string, headers: Record<string, string> = {}) =>
		new Request(`${ORIGIN}${path}`, { headers });

	test('describes the app in llms.txt when a route module passes its facts, by describe or by the catalogue', async () => {
		const server = withOptions();
		const described = await server.resource(request('/fixture-app/docs/llms.txt'), {
			describe: (project) => (project === 'fixture-app' ? FACTS : undefined),
		});
		const text = await described.text();
		expect(text.split('\n').slice(0, 3)).toEqual(['# Fixture App', '', `> ${FACTS.description}`]);
		expect(text).toContain('- Maker: Example, https://example.com');
		expect(text).toContain('](https://docs.example/fixture-app/docs/guide/first-tag.md): ');
		const catalogued = await server.resource(request('/fixture-app/docs/llms.txt'), {
			apps: () => [{ ...FACTS, id: 'fixture', project: 'fixture-app' }],
		});
		expect(await catalogued.text()).toBe(text);
		// A describer that knows nothing about the project leaves the compiled file in place.
		const unknown = await server.resource(request('/fixture-app/docs/llms.txt'), {
			describe: () => undefined,
		});
		expect((await unknown.text()).startsWith('# Fixture App\n\n> ')).toBe(true);
	});

	test("asks the host in the address's language, for llms.txt, llms-full.txt and a page's markdown", async () => {
		const server = withOptions();
		const asked: string[] = [];
		const host = {
			describe: (project: string, locale: string) => {
				asked.push(`describe ${project} ${locale}`);
				return locale === 'ja'
					? { ...FACTS, name: 'フィクスチャ', productUrl: 'https://example.com/ja/fixture' }
					: FACTS;
			},
		};
		const japanese = await (
			await server.resource(request('/ja/fixture-app/docs/llms.txt'), host)
		).text();
		expect(japanese.split('\n')[0]).toBe('# フィクスチャ');
		expect(japanese).toContain('https://example.com/ja/fixture');
		expect(japanese).toContain('\n## Optional\n');
		await server.resource(request('/ja/fixture-app/docs/llms-full.txt'), host);
		await server.resource(request('/ja/fixture-app/docs/guide/first-tag.md'), host);
		await server.resource(request('/fixture-app/docs/llms.txt'), host);
		// A page with no Chinese is served in English, and described in English.
		await server.resource(request('/zh/fixture-app/docs/guide/troubleshooting.md'), host);
		// A language the bundle does not hold is an English file, facts included.
		await server.resource(request('/de/fixture-app/docs/llms.txt'), host);
		await server.resource(request('/de/fixture-app/docs/llms-full.txt'), host);
		expect(asked).toEqual([
			'describe fixture-app ja',
			'describe fixture-app ja',
			'describe fixture-app ja',
			'describe fixture-app en',
			'describe fixture-app en',
			'describe fixture-app en',
			'describe fixture-app en',
		]);
		const fallback = await (
			await server.resource(request('/zh/fixture-app/docs/guide/troubleshooting.md'), host)
		).text();
		expect(fallback).toContain('product: "Fixture App"');
		expect(fallback).toContain('language: "en"');
		// The catalogue is asked the same way when there is no describe.
		const listed: string[] = [];
		await server.resource(request('/fr/fixture-app/docs/llms.txt'), {
			apps: (locale) => {
				listed.push(locale);
				return [{ ...FACTS, id: 'fixture', project: 'fixture-app' }];
			},
		});
		expect(listed).toEqual(['fr']);
	});

	test('a host with no answer in the language is asked in English, so the facts block stays', async () => {
		const server = withOptions();
		const englishOnly = {
			describe: (project: string, locale: string) =>
				project === 'fixture-app' && locale === 'en' ? FACTS : undefined,
		};
		const text = await (
			await server.resource(request('/ja/fixture-app/docs/llms.txt'), englishOnly)
		).text();
		expect(text.split('\n').slice(0, 3)).toEqual(['# Fixture App', '', `> ${FACTS.description}`]);
		expect(text).toContain('\n## Optional\n');
	});

	test('serves the compiled llms.txt with absolute links once there is an origin', async () => {
		const response = await withOptions().resource(url('/ja/fixture-app/docs/llms.txt'));
		const text = await response.text();
		expect(text).toBe(
			(bundle.objects.get('llms/ja.txt') as string).replace(
				/\]\(([a-z/-]+\.md)\)/g,
				(_match, path: string) => `](https://docs.example/ja/fixture-app/docs/${path})`,
			),
		);
		expect(response.headers.get('Content-Language')).toBe('ja');
	});

	test('gives each markdown page a canonical and a licence Link instead of noindex, and a front matter header', async () => {
		const response = await withOptions().resource(
			request('/ja/fixture-app/docs/guide/first-tag.md'),
			{
				describe: () => FACTS,
			},
		);
		expect(response.headers.get('Link')).toBe(
			`<https://docs.example/ja/fixture-app/docs/guide/first-tag>; rel="canonical", <${LICENCE.url}>; rel="license"`,
		);
		expect(response.headers.get('X-Robots-Tag')).toBeNull();
		const body = await response.text();
		expect(body.startsWith('---\ntitle: ')).toBe(true);
		expect(body).toContain('product: "Fixture App"');
		const unlicensed = await docsServer({ ...sources, origin: ORIGIN }).resource(
			url('/fixture-app/docs/index.md'),
		);
		expect(unlicensed.headers.get('Link')).toBe(
			'<https://docs.example/fixture-app/docs>; rel="canonical"',
		);
	});

	test('gives llms-full.txt a preamble and keeps noindex on it, with the product named by the bundle when the host says nothing', async () => {
		const response = await withOptions().resource(url('/fixture-app/docs/llms-full.txt'));
		expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
		const text = await response.text();
		expect(text.startsWith('# Fixture App documentation, full text\n')).toBe(true);
		expect(text).toContain('\n---\ntitle: "Scan your first tag"\n');
	});

	test('a raw object the build lacks is still a 500 naming it, with an origin and a description', async () => {
		const missing = { ...sources.text };
		delete missing[globKey(site, 'raw/en/guide/first-tag.md')];
		const server = docsServer({ ...sources, text: missing, origin: ORIGIN });
		for (const path of [
			'/fixture-app/docs/guide/first-tag.md',
			'/fixture-app/docs/llms-full.txt',
		]) {
			const response = await server.resource(url(path), { describe: () => FACTS });
			expect([
				response.status,
				(await response.text()).includes('raw/en/guide/first-tag.md'),
			]).toEqual([500, true]);
		}
	});

	test('answers a request whose validator still matches with a 304, and a URL alone always with the body', async () => {
		const server = withOptions();
		const first = await server.resource(request('/fixture-app/docs/index.md'));
		const etag = first.headers.get('ETag') as string;
		const byTag = await server.resource(
			request('/fixture-app/docs/index.md', { 'If-None-Match': etag }),
		);
		expect([byTag.status, byTag.body]).toEqual([304, null]);
		const stale = await server.resource(
			request('/fixture-app/docs/index.md', {
				'If-None-Match': '"other"',
			}),
		);
		expect(stale.status).toBe(200);
		expect((await server.resource(url('/fixture-app/docs/index.md'))).status).toBe(200);
	});

	test('a client that checks by date alone gets the new price, and no answer carries a date to check by', async () => {
		const server = withOptions();
		// A page's markdown names the product and no price, so its fact is the name.
		const at = (price: string) => ({
			describe: () => ({ ...FACTS, name: `App at ${price}`, pricing: { model: price } }),
		});
		const since = { 'If-Modified-Since': 'Sat, 01 Jan 2050 00:00:00 GMT' };
		for (const file of ['llms.txt', 'llms-full.txt', 'guide/first-tag.md']) {
			const path = `/fixture-app/docs/${file}`;
			const fact = (price: string) =>
				file.endsWith('.md') ? `product: "App at ${price}"` : `- Price: ${price}`;
			const before = await server.resource(request(path), at('US$10'));
			const after = await server.resource(request(path, since), at('US$20'));
			expect([before.status, after.status], file).toEqual([200, 200]);
			for (const response of [before, after])
				expect(response.headers.get('Last-Modified'), file).toBeNull();
			const body = await before.text();
			expect(body, file).toContain(fact('US$10'));
			expect(await after.text(), file).toContain(fact('US$20'));
			// By tag, over the whole body: the same change is a new body, and no change is a 304
			// with the headers of the 200, so it carries no date either.
			const etag = before.headers.get('ETag') as string;
			expect(etag, file).toBe(await etagOf(body));
			const byTag = async (price: string) =>
				server.resource(request(path, { 'If-None-Match': etag }), at(price));
			expect((await byTag('US$20')).status, file).toBe(200);
			const same = await byTag('US$10');
			expect(same.status, file).toBe(304);
			expect(Object.fromEntries(same.headers), file).toEqual(Object.fromEntries(before.headers));
		}
	});

	test('a page carries its update time and its markdown twin, absolute and with the licence once they are known', async () => {
		const plain = await docsServer(sources).page(
			url('/ja/fixture-app/docs/developer/architecture'),
		);
		expect([plain.data.updatedAt, plain.data.rawHref]).toEqual([
			'2026-01-05T09:00:00Z',
			'/ja/fixture-app/docs/developer/architecture.md',
		]);
		expect('rawUrl' in plain.data || 'licence' in plain.data).toBe(false);
		const full = await withOptions().page(url('/fixture-app/docs/guide/first-tag'));
		expect(full.data).toMatchObject({
			updatedAt: '2026-03-15T08:15:00Z',
			rawHref: '/fixture-app/docs/guide/first-tag.md',
			rawUrl: 'https://docs.example/fixture-app/docs/guide/first-tag.md',
			licence: LICENCE,
		});
	});

	test('an origin that is not one is a 500 naming it from every method, never a throw at construction', async () => {
		for (const origin of ['https://docs.example/', 'docs.example', 'https://docs.example/path']) {
			const server = docsServer({ ...sources, origin });
			const page = await thrown(server.page(url('/fixture-app/docs')));
			const resource = await server.resource(url('/fixture-app/docs/llms.txt'));
			let sitemap: unknown;
			try {
				server.sitemap();
			} catch (error) {
				sitemap = error;
			}
			for (const response of [page, resource, sitemap as Response]) {
				expect(response.status).toBe(500);
				expect(await response.text()).toContain(
					`The docs origin option "${origin}" is not an origin.`,
				);
			}
		}
		expect(() => docsServer({ ...sources, origin: 'http://localhost:5173' })).not.toThrow();
	});

	test('sitemap rows carry each language their own date and the newest of them', () => {
		const rows = new Map(
			docsServer(sources)
				.sitemap()
				.map((row) => [row.path, row]),
		);
		const firstTag = rows.get('/fixture-app/docs/guide/first-tag');
		expect(firstTag?.lastmod).toBe('2026-03-15');
		expect(firstTag?.lastmods).toEqual({
			en: '2026-03-15',
			zh: '2026-02-10',
			ar: '2026-02-10',
			es: '2026-02-10',
			ja: '2026-02-10',
			fr: '2026-02-10',
			'pt-BR': '2026-02-10',
		});
		const chip = rows.get('/fixture-app/docs/reference/chip-support');
		expect(Object.keys(chip?.lastmods ?? {})).toEqual(chip?.languages);
		expect(chip?.lastmod).toBe('2026-02-10');
	});

	test('names the machine addresses of a mount for a host linking them from its own pages', () => {
		expect(docsMachineUrls(ORIGIN, site)).toEqual({
			llms: 'https://docs.example/fixture-app/docs/llms.txt',
			llmsFull: 'https://docs.example/fixture-app/docs/llms-full.txt',
		});
		expect(docsMachineUrls(undefined, site, 'ja')).toEqual({
			llms: '/ja/fixture-app/docs/llms.txt',
			llmsFull: '/ja/fixture-app/docs/llms-full.txt',
		});
	});
});
