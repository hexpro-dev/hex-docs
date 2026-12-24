/**
 * Reading an app repository's `docs/` tree.
 *
 * Everything the compiler reads resolves against `docs/site/`, and anything that
 * escapes it is refused. The whole of that protection is a symlink refusal in the walk
 * below, and that is sufficient rather than minimal: a symlink is the only thing git
 * can carry into a checkout that points outside the tree. There is deliberately no
 * per-file `realpath` check, because it does not resolve hard links either, git cannot
 * represent one, and a comment claiming a protection that does not exist is how the
 * guard gets trusted by the next person to touch it.
 *
 * The deny list is the one file read from outside `docs/site/`, and its own contract
 * says why: it names the strings that must never ship, so keeping it inside the tree the
 * publisher reads would be the same mistake in miniature.
 */

import { readFileSync, readdirSync, statSync, type Dirent } from 'node:fs';
import { join, relative, sep } from 'node:path';

import type { Locale } from '../../../src/contracts/locales.js';
import { SOURCE_LOCALE, matchLocale, sortLocales } from '../../../src/contracts/locales.js';
import { isNavDoc, isNavGroup, type NavItem, type NavTree } from '../../../src/contracts/nav.js';
import type { DenyList, DocsProjectConfig } from '../../../src/contracts/project.js';
import {
	DENY_LIST_RELATIVE,
	FORBIDDEN_SOURCE_NAMES,
	SITE_ROOT_RELATIVE,
} from '../../../src/contracts/project.js';
import { INDEX_SEGMENT, parseSlug, slugToPath } from '../../../src/contracts/slug.js';
import { SNIPPET_ID_PATTERN } from '../../../src/contracts/source.js';
import type { ZodType } from 'zod';

import {
	denyListSchema,
	docsProjectConfigSchema,
	navTreeSchema,
} from '../contracts/config.schema.js';

import { raw, type RawFinding } from './types.js';
import { readRepository, type RepositoryState } from './git.js';

/** One markdown file in the tree. */
export interface SourceDocument {
	/** Relative to `docs/site/`, which is what a finding and the manifest both carry. */
	file: string;
	/** Relative to the repository root, which is what git answers about. */
	repoPath: string;
	locale: Locale;
	/** The slug for a page, the id for a snippet. */
	id: string;
	text: string;
}

export interface LoadedAsset {
	/** Relative to `docs/site/`, e.g. `assets/scan-screen.png`. */
	file: string;
	repoPath: string;
	bytes: Buffer;
}

export interface LoadedProject {
	appRoot: string;
	siteRoot: string;
	/** Absent when the tree is not in a git repository at all. */
	repository: RepositoryState | undefined;
	config: DocsProjectConfig;
	nav: NavTree;
	/**
	 * `null` when `docs/docs.private.json` is absent, and `null` again when it is present
	 * and does not validate.
	 *
	 * Absence is not reported here, and stating that plainly matters: a deny scan that
	 * examined nothing has cleared nothing, so whoever runs the scan is the one that owes
	 * the report. That is `no-competitor-name` and `internal-leak` in `lint/prose.ts`,
	 * each of which turns a null list into a finding naming the path it would have read. `null` rather than an empty list is what lets that caller tell "there is
	 * no list" from "the list is empty", which are the same scan and different answers.
	 */
	denyList: DenyList | null;
	/** Slug to locale to file. */
	pages: Map<string, Map<Locale, SourceDocument>>;
	/** Snippet id to locale to file. */
	snippets: Map<string, Map<Locale, SourceDocument>>;
	/** Path relative to `docs/site/` to its bytes. */
	assets: Map<string, LoadedAsset>;
	findings: RawFinding[];
	/** Files the walk actually read, so a run that examined nothing can fail. */
	examined: number;
}

/**
 * A state in which there is no project to compile.
 *
 * Thrown rather than reported, because every finding downstream would be a consequence
 * of this one and a report listing four hundred of them buries the sentence that
 * matters.
 */
export class ProjectError extends Error {
	readonly finding: RawFinding;

	constructor(finding: RawFinding) {
		super(finding.message);
		this.name = 'ProjectError';
		this.finding = finding;
	}
}

/** A Zod issue path to an RFC 6901 pointer, so a finding can point inside the file. */
function pointerOf(path: readonly (string | number | symbol)[]): string {
	if (path.length === 0) return '';
	return `/${path.map((part) => String(part).replaceAll('~', '~0').replaceAll('/', '~1')).join('/')}`;
}

function readJson(path: string, file: string): unknown {
	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch {
		throw new ProjectError(
			raw('front-matter-invalid', { kind: 'file', file }, null, `${file} is missing.`, {
				remediation: 'Run hexdocs init in the app repository, or restore the file from git.',
			}),
		);
	}
	try {
		return JSON.parse(text) as unknown;
	} catch (error) {
		throw new ProjectError(
			raw(
				'front-matter-invalid',
				{ kind: 'file', file },
				null,
				`${file} is not valid JSON: ${(error as Error).message}`,
				{ remediation: 'Fix the syntax. Nothing downstream can read the project without it.' },
			),
		);
	}
}

function parseConfig<T>(
	schema: ZodType<T>,
	value: unknown,
	file: string,
	fatal: boolean,
	findings: RawFinding[],
): T | undefined {
	const result = schema.safeParse(value);
	if (result.success) return result.data;

	const reported = result.error.issues.map((issue) =>
		raw(
			'front-matter-invalid',
			{ kind: 'pointer', file, pointer: pointerOf(issue.path) },
			null,
			issue.message,
			{
				remediation: `Fix ${file}${pointerOf(issue.path) === '' ? '' : ` at ${pointerOf(issue.path)}`}. The schema is generated from the same Zod that validates here, so an editor pointed at kit/schema will complete it.`,
			},
		),
	);
	if (fatal) {
		throw new ProjectError(
			reported[0] ??
				raw('front-matter-invalid', { kind: 'file', file }, null, `${file} does not validate.`),
		);
	}
	findings.push(...reported);
	return undefined;
}

/**
 * An exception in the deny list for a language this project does not publish.
 *
 * An error, although it excepts nothing. Whoever wrote it believes a language is covered,
 * and the code beside the one they meant is one letter away.
 */
function unpublishedExceptions(
	denyList: DenyList | null,
	published: readonly Locale[],
): RawFinding[] {
	return (denyList?.strings ?? []).flatMap((entry, index) =>
		typeof entry === 'string'
			? []
			: entry.exceptLocales.flatMap((locale, position) =>
					published.includes(locale)
						? []
						: [
								raw(
									'front-matter-invalid',
									{
										kind: 'pointer',
										file: 'docs.private.json',
										pointer: `/strings/${index}/exceptLocales/${position}`,
									},
									null,
									`The exception for "${entry.string}" names ${locale}, which this project does not publish.`,
									{
										remediation: `Write the language you meant, or remove it. This project publishes ${published.join(', ')}.`,
									},
								),
							],
				),
	);
}

/** Every file under `directory`, relative to it, with symlinks refused rather than followed. */
function walk(directory: string, base: string, findings: RawFinding[]): string[] {
	const found: string[] = [];
	let entries: Dirent[];
	try {
		entries = readdirSync(directory, { withFileTypes: true });
	} catch {
		return found;
	}

	for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
		const full = join(directory, entry.name);
		const relativePath = relative(base, full).split(sep).join('/');

		if (entry.isSymbolicLink()) {
			findings.push(
				raw(
					'source-layout',
					{ kind: 'file', file: relativePath },
					null,
					'A symbolic link inside the publishable root.',
					{
						remediation:
							'Delete it. A symlink is the only way a checked-out tree can point outside itself, and refusing it is the whole of what keeps a page from escaping docs/site.',
					},
				),
			);
			continue;
		}

		if ((FORBIDDEN_SOURCE_NAMES as readonly string[]).includes(entry.name)) {
			findings.push(
				raw(
					'wiring-forbidden-agent-files',
					{ kind: 'file', file: relativePath },
					null,
					`"${entry.name}" cannot live under docs/site/.`,
					{
						remediation:
							'Move it to docs/, one level up. sync-public.sh copies docs/site into the public mirror and its prune step deletes these four names afterwards, so a release dies there with an error about a file nobody put here on purpose.',
					},
				),
			);
			continue;
		}

		if (entry.isDirectory()) {
			found.push(...walk(full, base, findings));
			continue;
		}
		found.push(relativePath);
	}

	return found;
}

/**
 * A page and a section root that publish at one address: `guide.md` beside
 * `guide/index.md`.
 *
 * Both are valid slugs, so `parseSlug` has no complaint about either, and the collision
 * only exists between them. Addresses carry no trailing slash, so `guide` and `guide/index`
 * are both served at `<mount>/guide`. A consuming site then declares two page routes with
 * one path, and React Router refuses a route table holding two routes with one id when it
 * loads it, naming the route id rather than either file.
 *
 * Checked over the union of every locale's slugs rather than per locale, because the two
 * files can sit in different languages. `content/ja/guide.md` beside
 * `content/en/guide/index.md` is the same collision: the Japanese page is served at
 * `/ja/<mount>/guide` and the English section root falls back to exactly that address. A
 * check that looked inside one locale at a time would find nothing in either.
 *
 * Reported once per colliding slug, at the leaf's file in the first locale that has it,
 * with both files named. Neither page is dropped. Dropping one would pick a winner the
 * author did not choose and turn every link to it into a second error somewhere else, and
 * the finding is an error, so nothing publishes either way.
 */
function addressCollisions(
	pages: ReadonlyMap<string, ReadonlyMap<Locale, SourceDocument>>,
): RawFinding[] {
	const suffix = `/${INDEX_SEGMENT}`;
	const first = (byLocale: ReadonlyMap<Locale, SourceDocument>): [Locale, SourceDocument] => {
		const locale = sortLocales([...byLocale.keys()])[0] as Locale;
		return [locale, byLocale.get(locale) as SourceDocument];
	};
	const found: RawFinding[] = [];
	for (const slug of [...pages.keys()].sort()) {
		if (!slug.endsWith(suffix)) continue;
		const leaf = slug.slice(0, -suffix.length);
		const leaves = pages.get(leaf);
		if (leaves === undefined) continue;
		const [locale, page] = first(leaves);
		const [, root] = first(pages.get(slug) as ReadonlyMap<Locale, SourceDocument>);
		found.push(
			raw(
				'slug-reserved',
				{ kind: 'file', file: page.file },
				locale,
				`${page.file} and ${root.file} are both served at "${leaf}": a page and a section root cannot share a path.`,
				{
					remediation: `Rename one of them, in every language that has it: move the page into the section as ${leaf}/<name>.md, or rename the section. Addresses carry no trailing slash, so the two are one address, and a consuming site refuses a route table that holds it twice.`,
				},
			),
		);
	}
	return found;
}

/** One `redirectFrom` entry, with the page that declares it. */
export interface RedirectDeclaration {
	/** The old slug, as the author typed it. */
	readonly from: string;
	/** The slug of the page whose front matter declares it. */
	readonly to: string;
	/** The declaring page's file, relative to `docs/site/`. */
	readonly file: string;
	/** The line of the `redirectFrom` key, where the reader recorded one. */
	readonly line: number | undefined;
}

/**
 * A slug's address under the mount, which is what a route row is keyed by.
 *
 * A slug `parseSlug` refuses is compared as it is spelled. That can only miss a collision
 * with a name the compiler has already refused to publish under another finding.
 */
function addressOf(slug: string): string {
	const parsed = parseSlug(slug);
	return parsed.ok ? slugToPath(parsed.slug) : slug;
}

/**
 * A redirect source served at an address a page or another redirect source already has.
 *
 * `redirectFrom: guide` beside a `guide/index` page is the case that made this necessary.
 * The manifest's redirect table drops a source whose slug is a published page, but it
 * compares slugs, and addresses carry no trailing slash, so `guide` and `guide/index` pass
 * that filter as two names for one address. The bundle then publishes the redirect,
 * `hexdocs sync` refuses to write the site config that would carry it, and the author
 * hears about it in the web repository, a publish later and in terms of a config they did
 * not edit. Two sources at one address are the same failure: a request is answered from
 * one lookup keyed by address, so one of them would never be answered.
 *
 * Checked against the union of every locale's slugs, drafts included, which is what the
 * page and section-root arm above already does: a page that exists only in Japanese, or
 * only as a draft, still owns its address the moment it is published, and a check that
 * waited for that would fire on the commit that did nothing wrong. An exact slug match is
 * reported too, although the manifest filter already drops it, because dropping it is
 * silent and the redirect the author wrote does nothing.
 *
 * Reported at the declaring page's `redirectFrom` line, once per colliding entry, naming
 * the file that already holds the address. Nothing is dropped here; `buildBundle`'s filters
 * are unchanged, and the finding is an error, so nothing publishes either way.
 */
export function redirectCollisions(
	pages: ReadonlyMap<string, ReadonlyMap<Locale, SourceDocument>>,
	declarations: readonly RedirectDeclaration[],
): RawFinding[] {
	const owners = new Map<string, string>();
	for (const slug of [...pages.keys()].sort()) {
		const address = addressOf(slug);
		if (owners.has(address)) continue;
		const byLocale = pages.get(slug) as ReadonlyMap<Locale, SourceDocument>;
		const locale = sortLocales([...byLocale.keys()])[0] as Locale;
		owners.set(address, (byLocale.get(locale) as SourceDocument).file);
	}

	const sources = new Map<string, RedirectDeclaration>();
	const found: RawFinding[] = [];
	const ordered = [...declarations].sort((a, b) =>
		a.file === b.file ? (a.from < b.from ? -1 : a.from > b.from ? 1 : 0) : a.file < b.file ? -1 : 1,
	);
	for (const declaration of ordered) {
		const address = addressOf(declaration.from);
		const at = {
			kind: 'file' as const,
			file: declaration.file,
			...(declaration.line === undefined ? {} : { line: declaration.line }),
		};
		const owner = owners.get(address);
		if (owner !== undefined) {
			found.push(
				raw(
					'slug-reserved',
					at,
					SOURCE_LOCALE,
					`${declaration.file} redirects from "${declaration.from}", which is the address ${owner} is served at: a redirect source cannot share an address with a page.`,
					{
						remediation: `Remove "${declaration.from}" from redirectFrom, or rename the page at that address. Addresses carry no trailing slash, so a slug and the section root of the same name are one address, and a site config carrying both is refused by hexdocs sync.`,
						excerpt: declaration.from,
					},
				),
			);
			continue;
		}
		const earlier = sources.get(address);
		if (earlier !== undefined) {
			found.push(
				raw(
					'slug-reserved',
					at,
					SOURCE_LOCALE,
					`${declaration.file} redirects from "${declaration.from}", and ${earlier.file} redirects from "${earlier.from}", which is the same address: two redirect sources cannot share an address.`,
					{
						remediation: `Keep one of the two entries. A request is answered from one table keyed by address, so only one redirect could ever be followed, and which one would depend on file order.`,
						excerpt: declaration.from,
					},
				),
			);
			continue;
		}
		sources.set(address, declaration);
	}
	return found;
}

/**
 * Every nav label that is missing one of the project's own languages, as one finding.
 *
 * The rule belongs to two files at once, which is why no schema states it: `nav.json`
 * holds the labels and `docs.json` says which languages they have to cover. One finding
 * naming every gap rather than one per gap, because adding a language to `i18n.locales`
 * leaves every label short by it on the same day, and the person doing it wants the list.
 */
function labelGaps(nav: NavTree, locales: readonly Locale[]): RawFinding | undefined {
	const gaps: string[] = [];
	const walkItems = (items: readonly NavItem[]): void => {
		for (const item of items) {
			if (isNavDoc(item)) continue;
			const missing = locales.filter((locale) => item.label[locale] === undefined);
			const name = isNavGroup(item) ? `the group "${item.group}"` : `the link to ${item.link}`;
			if (missing.length > 0) gaps.push(`${name} has no label in ${missing.join(', ')}`);
			if (isNavGroup(item)) walkItems(item.items);
		}
	};
	walkItems(nav.items);
	if (gaps.length === 0) return undefined;
	return raw(
		'front-matter-invalid',
		{ kind: 'file', file: 'nav.json' },
		null,
		`nav.json does not cover docs.json i18n.locales: ${gaps.join('; ')}.`,
		{
			remediation:
				'Add the missing labels. A sidebar heading in English over pages in another language reads as a fault to every reader who sees it.',
		},
	);
}

export function loadProject(appRoot: string): LoadedProject {
	// Split on '/' rather than written as two literals, so this is the same string the
	// allowlist editor writes and there is no second spelling of the publishable root.
	const siteRoot = join(appRoot, ...SITE_ROOT_RELATIVE.split('/'));
	const findings: RawFinding[] = [];

	const config = parseConfig<DocsProjectConfig>(
		docsProjectConfigSchema,
		readJson(join(siteRoot, 'docs.json'), 'docs.json'),
		'docs.json',
		true,
		findings,
	) as DocsProjectConfig;
	const nav = parseConfig<NavTree>(
		navTreeSchema,
		readJson(join(siteRoot, 'nav.json'), 'nav.json'),
		'nav.json',
		true,
		findings,
	) as NavTree;
	const gaps = labelGaps(nav, config.i18n.locales);
	if (gaps !== undefined) throw new ProjectError(gaps);

	let denyList: DenyList | null = null;
	try {
		statSync(join(appRoot, ...DENY_LIST_RELATIVE.split('/')));
		denyList =
			parseConfig<DenyList>(
				denyListSchema,
				readJson(join(appRoot, ...DENY_LIST_RELATIVE.split('/')), 'docs.private.json'),
				'docs.private.json',
				false,
				findings,
			) ?? null;
	} catch {
		denyList = null;
	}
	findings.push(...unpublishedExceptions(denyList, config.i18n.locales));

	const repository = readRepository(appRoot);
	const repoPrefix =
		repository === undefined ? '' : `${relative(repository.root, siteRoot).split(sep).join('/')}/`;

	const pages = new Map<string, Map<Locale, SourceDocument>>();
	const snippets = new Map<string, Map<Locale, SourceDocument>>();
	const assets = new Map<string, LoadedAsset>();
	let examined = 0;

	const declared = new Set<Locale>(config.i18n.locales);
	const seenLocaleDirectory = new Map<Locale, string>();

	for (const file of walk(siteRoot, siteRoot, findings)) {
		if (file === 'docs.json' || file === 'nav.json') continue;
		examined += 1;
		const segments = file.split('/');
		const root = segments[0] as string;
		const full = join(siteRoot, file);

		if (root === 'assets') {
			assets.set(file, { file, repoPath: `${repoPrefix}${file}`, bytes: readFileSync(full) });
			continue;
		}

		if (root !== 'content' && root !== 'snippets') {
			findings.push(
				raw(
					'source-layout',
					{ kind: 'file', file },
					null,
					`"${root}/" is not part of a documentation tree.`,
					{
						remediation:
							'The publishable root holds docs.json, nav.json, content/, snippets/ and assets/. Anything else is copied to the public mirror with no route to it.',
					},
				),
			);
			continue;
		}

		const directory = segments[1];
		if (directory === undefined || segments.length < 3) {
			findings.push(
				raw(
					'source-layout',
					{ kind: 'file', file },
					null,
					`${file} is not inside a locale directory.`,
					{
						remediation: `Move it to ${root}/<locale>/. The locale comes from the directory and from nothing else.`,
					},
				),
			);
			continue;
		}

		const matched = matchLocale(directory);
		if (!matched.ok) {
			findings.push(
				raw('translation-missing', { kind: 'file', file }, null, matched.message, {
					remediation: `Rename or remove ${root}/${directory}/.`,
				}),
			);
			continue;
		}
		const locale = matched.locale;
		if (!matched.canonical) {
			findings.push(
				raw(
					'translation-missing',
					{ kind: 'file', file },
					locale,
					`"${directory}" is a spelling of "${locale}" rather than the spelling this package uses.`,
					{
						remediation: `Rename the directory to "${locale}". Two spellings of one language produce two directories that compile into each other.`,
					},
				),
			);
		}
		const previous = seenLocaleDirectory.get(locale);
		if (previous !== undefined && previous !== directory) {
			findings.push(
				raw(
					'translation-missing',
					{ kind: 'file', file },
					locale,
					`Both "${previous}" and "${directory}" resolve to the locale "${locale}".`,
					{ remediation: 'Merge them. One language has one directory.' },
				),
			);
		}
		seenLocaleDirectory.set(locale, directory);

		if (!declared.has(locale)) {
			findings.push(
				raw(
					'translation-missing',
					{ kind: 'file', file },
					locale,
					`"${locale}" is not in this project's i18n.locales.`,
					{
						remediation: `Add it to docs.json i18n.locales, or remove the directory. Declared: ${sortLocales(declared).join(', ')}.`,
					},
				),
			);
			continue;
		}

		if (!file.endsWith('.md')) {
			findings.push(
				raw('source-layout', { kind: 'file', file }, locale, `${file} is not a markdown file.`, {
					remediation: 'Content is markdown. Images belong in assets/.',
				}),
			);
			continue;
		}

		const text = readFileSync(full, 'utf8');
		const id = segments.slice(2).join('/').replace(/\.md$/, '');
		const document: SourceDocument = {
			file,
			repoPath: `${repoPrefix}${file}`,
			locale,
			id,
			text,
		};

		if (root === 'snippets') {
			if (!SNIPPET_ID_PATTERN.test(id)) {
				findings.push(
					raw('snippet-resolves', { kind: 'file', file }, locale, `"${id}" is not a snippet id.`, {
						remediation:
							'Snippet ids are one slug segment, because they are only ever a filename and a key. Move it out of a subdirectory.',
					}),
				);
				continue;
			}
			const byLocale = snippets.get(id) ?? new Map<Locale, SourceDocument>();
			byLocale.set(locale, document);
			snippets.set(id, byLocale);
			continue;
		}

		const parsed = parseSlug(id);
		if (!parsed.ok) {
			findings.push(
				raw('slug-reserved', { kind: 'file', file }, locale, parsed.message, {
					remediation:
						'Rename the file. The slug is the path and a page cannot disagree with its own address.',
				}),
			);
			continue;
		}
		const byLocale = pages.get(id) ?? new Map<Locale, SourceDocument>();
		byLocale.set(locale, document);
		pages.set(id, byLocale);
	}

	findings.push(...addressCollisions(pages));

	return {
		appRoot,
		siteRoot,
		repository,
		config,
		nav,
		denyList,
		pages,
		snippets,
		assets,
		findings,
		examined,
	};
}
