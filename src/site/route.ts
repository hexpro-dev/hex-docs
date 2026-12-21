/**
 * Everything a docs route decides before anything renders.
 *
 * The consuming site's loader calls this and hands the result straight to `DocsPage`, so
 * every decision that depends on the manifest, the site config or the requested address is
 * made once, here, in a pure async function with one injected reader. The renderer then
 * branches on data rather than deriving anything, which is what makes the whole shell
 * testable by constructing this object.
 *
 * ## What it refuses, and why refusing is better than rendering
 *
 * An AST major this runtime does not know is a refusal rather than a page of skipped
 * nodes. `ast.ts` calls `unhandledNode` a last resort and says the real guard is upstream;
 * this is upstream. A bundle compiled at `ast-2` and read by an `ast-1` renderer would
 * render most of a page and silently drop the rest, which is the failure that looks
 * exactly like a working page.
 *
 * A payload that is not shaped like a compiled page is also a refusal. The renderer is
 * handed JSON fetched from the consuming site's own origin, and a truncated or half-written
 * file otherwise becomes an exception inside a React render, which on both consumers means
 * a hydration error that client-renders the entire site shell. Zod lives in `kit/` and this
 * half may import only `react`, so the check is hand-written and deliberately shallow: it
 * covers the fields the renderer branches on and leaves the rest to `unhandledNode`.
 */

import { AST_VERSION, type Block, type Heading } from '../contracts/ast.js';
import type { DocsLicence } from '../contracts/host.js';
import { isLocale, LOCALES, type Locale } from '../contracts/locales.js';
import type { BundleManifest, PageLocaleRecord, PageRecord } from '../contracts/manifest.js';
import type { CompiledPage } from '../contracts/page.js';
import type {
	DocsRouteVersion,
	DocsSeo,
	DocsSiteConfig,
	DocsTranslationNotice,
} from '../contracts/site.js';
import { isSectionRoot, requireSlug, slugParent, type ParsedSlug } from '../contracts/slug.js';
import { shellStrings, uiString, type ShellStrings } from '../ui/strings.js';
import { docsHref, docsHrefFor, docsRawHref, type DocsAddress } from './address.js';
import { seoFor, translationNotice } from './notice.js';

export interface DocsRouteInput {
	manifest: BundleManifest;
	site: DocsSiteConfig;
	/** The locale from the URL. */
	locale: Locale;
	/** The slug from the URL, in wire form. */
	slug: string;
	/** The version label from a `/v/<label>/` address, if the reader pinned one. */
	pinned?: string;
	/** Where the prefetched bundle's objects are served from. */
	bundleBase: string;
	/** For the edit link. Absent means no link. */
	edit?: { repo: string; branch: string; root: string };
	/** Reads one compiled page payload. The consumer supplies it, usually a lazy glob. */
	load: (locale: Locale, slug: string) => Promise<unknown>;
}

/**
 * `labelLocale` is on all three of these for one reason, and it is the same reason each time.
 *
 * A row in the tree, a crumb in the trail and a neighbour in the pager are another page's
 * title, which the manifest gives in the reader's language where that page is translated and
 * in the source's where it is not. The list around it is the interface's furniture and runs
 * the reader's way; the row's own words may be in a different language from the row beside
 * it. Only the manifest read knows which, so it is carried here and the renderer marks each
 * label with it.
 */
export type DocsNavNode =
	| {
			kind: 'doc';
			slug: string;
			label: string;
			labelLocale: Locale;
			href: string;
			current: boolean;
	  }
	| {
			kind: 'section';
			slug: string;
			label: string;
			labelLocale: Locale;
			href: string;
			current: boolean;
			items: DocsNavNode[];
	  }
	| {
			/**
			 * A `nav.json` group: a label over rows, with no page and no address of its own.
			 * `id` is the group's id, unique in the nav, and stable because authors choose it.
			 */
			kind: 'group';
			id: string;
			/** How many times this group was drawn before, in a section it spans. Zero for most. */
			occurrence: number;
			label: string;
			labelLocale: Locale;
			items: DocsNavNode[];
	  };

export interface DocsCrumb {
	label: string;
	labelLocale: Locale;
	href: string;
}

export interface DocsPager {
	title: string;
	labelLocale: Locale;
	href: string;
}

/** Everything `DocsPage` needs, and nothing it has to derive. Plain JSON throughout. */
export interface DocsPageData {
	page: CompiledPage;
	/** The locale from the URL, which is the interface language. */
	locale: Locale;
	/**
	 * Everything the shell says, in that language and no other.
	 *
	 * In the page data so that a browser receives one language: `ui/shell.ts` says why the
	 * renderer cannot look the words up itself.
	 */
	shell: ShellStrings;
	/**
	 * The bundle's own source locale.
	 *
	 * The translation notice links to it, in both of its states: a fallback sends the
	 * reader to the address that matches the words they are already reading, and a stale
	 * translation sends them to the page that is up to date. Hard-coding English here
	 * would be a second declaration of something the manifest already states.
	 */
	sourceLocale: Locale;
	address: DocsAddress;
	bundleBase: string;
	version: DocsRouteVersion;
	notice: DocsTranslationNotice;
	/** The label for the docs mount itself, from the site config, in the reader's language. */
	navLabel: string;
	nav: DocsNavNode[];
	breadcrumb: DocsCrumb[];
	previous?: DocsPager;
	next?: DocsPager;
	/** Heading alias to heading id, for a deep link written against another language. */
	aliases: Record<string, string>;
	/** The locale whose search index this page should query. */
	searchLocale: Locale;
	editUrl?: string;
	/**
	 * When the words on the page were last changed: the manifest's `updatedAt` for the locale
	 * the page is served in, which on a fallback is the source's. The shell prints it and a host
	 * can put it in its structured data.
	 */
	updatedAt: string;
	/**
	 * When the words on the page were first published: the manifest's `createdAt` for the same
	 * locale `updatedAt` comes from, so on a fallback it is the source's. Absent for a bundle
	 * compiled before the manifest recorded it, and for a page git could not date. A host puts
	 * it in its structured data as `datePublished` when it is here, and states nothing when it
	 * is not.
	 */
	createdAt?: string;
	/**
	 * The page's markdown twin at the reader's address, root-relative: `/ja/hex-nfc/docs/guide/index.md`.
	 * It falls back per page exactly as the HTML page does. The shell's page menu fetches and
	 * links it, and a host advertises it with `<link rel="alternate" type="text/markdown">`.
	 */
	rawHref: string;
	/**
	 * The same address, absolute, when the server was given an origin. The page menu's links that
	 * hand the page to an assistant are drawn only when this exists, because a relative address
	 * means nothing to a service on another site.
	 */
	rawUrl?: string;
	/** The documentation's licence, when the server was given one. The shell states it. */
	licence?: DocsLicence;
}

export type DocsRouteResult =
	| { ok: true; seo: DocsSeo; data: DocsPageData }
	| { ok: false; reason: 'redirect'; to: string }
	| { ok: false; reason: 'no-such-page' | 'no-such-version' | 'unsupported-ast' | 'bad-payload' };

/**
 * A shallow structural check over a payload this half did not produce.
 *
 * Deliberately not a schema. It covers what the renderer branches on and what the shell
 * prints, which is the set whose absence produces an exception rather than a gap; anything
 * deeper is `unhandledNode`'s job, and duplicating the compiler's schema here would be a
 * second definition of the page format with nothing keeping the two in step.
 */
export function looksLikePage(value: unknown): value is CompiledPage {
	if (typeof value !== 'object' || value === null) return false;
	const page = value as Partial<CompiledPage>;
	return (
		typeof page.slug === 'string' &&
		typeof page.title === 'string' &&
		typeof page.description === 'string' &&
		typeof page.locale === 'string' &&
		isLocale(page.locale) &&
		Array.isArray(page.body) &&
		Array.isArray(page.headings) &&
		typeof page.toc === 'boolean' &&
		typeof page.reading === 'object' &&
		page.reading !== null &&
		typeof page.translation === 'object' &&
		page.translation !== null
	);
}

/**
 * Slugs the bundle carries that the site config does not list, and the reverse.
 *
 * Not called by the route: `hexdocs prefetch` calls it before a build, and it exists
 * because the failure is invisible at runtime. `site.pages` is written by `hexdocs sync`
 * at one commit and is the sole input to the route rows, while the manifest is the
 * authority on what the bundle contains. A bundle carrying a slug the config predates
 * renders in the sidebar and in prev/next and has no route row, so every link to it is a
 * 404; a config carrying a slug the bundle lacks has a route row that 404s.
 */
export function pageSkew(
	manifest: BundleManifest,
	site: DocsSiteConfig,
): { inBundleOnly: string[]; inConfigOnly: string[] } {
	const bundle = new Set(Object.keys(manifest.pages));
	const config = new Set(site.pages);
	return {
		inBundleOnly: [...bundle].filter((slug) => !config.has(slug)).sort(),
		inConfigOnly: [...config].filter((slug) => !bundle.has(slug)).sort(),
	};
}

/**
 * The locales a page is indexable in, in `LOCALES` order.
 *
 * Read from the manifest's effective state, which is the state the served payload's
 * notice is derived from, so a locale is here exactly when `seoFor` says `indexable` for a
 * request in it. `scaffolded` and `missing` fold to a fallback notice and `noindex`, so
 * they are the two states that take a locale out. The order is the contract's, not the
 * record's key order, because a host renders these as a list of alternates and a sitemap
 * group, and two orders is a diff on every build that changes nothing.
 */
export function indexableLanguages(record: PageRecord): Locale[] {
	return LOCALES.filter((locale) => {
		const entry = record.locales[locale];
		if (entry === undefined) return false;
		const state = entry.effective ?? entry.state;
		return state !== 'scaffolded' && state !== 'missing';
	});
}

/**
 * The locale a page is served in, as a page and as raw markdown.
 *
 * The requested locale when the page has a record there whose own state is not
 * `scaffolded`, and the source locale otherwise. A scaffolded file is not a translation.
 * `hexdocs scaffold` writes the source's headings with a TODO under each, and a copy of the
 * source body is the other thing that sets the state. Serving it put a page of TODO markers
 * under a notice telling the reader the page has not been translated, while the markdown
 * at the same address already answered with the source. The source page carries the words
 * that notice promises, and `translationNotice` still folds it to a fallback because its
 * locale is not the reader's.
 *
 * The page's own state and not its effective one. A page translated in its own right that
 * transcludes a scaffolded snippet is still served in the requested language, because the
 * file is that language: the payload's notice reads the effective state, and
 * `Content-Language` on the markdown describes the file.
 *
 * One function for the page route and the markdown route, because two copies of this
 * decision are how they came to disagree. `test/site/divergence.test.ts` serves a page
 * `hexdocs scaffold` wrote, and `test/site/serve.test.ts` holds the own-state choice.
 */
export function servedLocale(record: PageRecord, requested: Locale, source: Locale): Locale {
	const own = record.locales[requested];
	return own !== undefined && own.state !== 'scaffolded' ? requested : source;
}

/** Every heading in a body, depth first, so aliases can be collected without a second walk. */
function headings(blocks: readonly Block[]): Heading[] {
	const found: Heading[] = [];
	const walk = (nodes: readonly Block[]): void => {
		for (const node of nodes) {
			if (node.type === 'heading') found.push(node);
			else if (node.type === 'blockquote' || node.type === 'callout') walk(node.children);
			else if (node.type === 'list') for (const item of node.children) walk(item.children);
			else if (node.type === 'steps') for (const step of node.children) walk(step.children);
		}
	};
	walk(blocks);
	return found;
}

/**
 * Alias to heading id.
 *
 * A translated page carries the source locale's slug here, so a deep link written against
 * the English page still lands on the right section of the Japanese one, and a renamed
 * heading carries its former slug so a link from a support reply written last year still
 * works. The renderer emits `id` and leaves the rest to a scroll handler, which is what
 * this map is for.
 */
export function aliasMap(page: CompiledPage): Record<string, string> {
	const map: Record<string, string> = {};
	for (const heading of headings(page.body)) {
		for (const alias of heading.aliases ?? []) map[alias] = heading.id;
	}
	return map;
}

/**
 * One page's label for a list, and the language the words in it are actually in.
 *
 * The locale used to be thrown away, and throwing it away is what made the trail, the pager
 * and the sidebar wrong. Those three are the interface's furniture and their rows are other
 * pages' titles, which this returns in the reader's language where that page is translated
 * and in the source's where it is not. Marking the whole container the reader's language
 * therefore declared every untranslated row to be Arabic: measured on hex-web, a crumb whose
 * label ends in a full stop painted the stop before its first word, and a screen reader was
 * told four English page titles were Arabic. The chooser is the only thing that knows which
 * of the two it took, so it says which.
 */
function labelOf(
	record: PageLocaleRecord | undefined,
	fallback: PageLocaleRecord | undefined,
	requested: Locale,
	source: Locale,
): { label: string; locale: Locale } {
	const chosen = record ?? fallback;
	return {
		// `navTitle` first, because that is the field's entire purpose and the sidebar is the
		// only place it is read. The title is the fallback, and the slug never appears: a page
		// with no record in any locale is not in the nav at all.
		label: chosen?.navTitle ?? chosen?.title ?? '',
		// The reader's own language when there is no record in either, because the label is
		// then the empty string and a mark on it would announce a change into nothing.
		locale: record !== undefined || chosen === undefined ? requested : source,
	};
}

/**
 * The sidebar, derived from the manifest's flat nav order, the slug hierarchy and the
 * `nav.json` groups each page sits in.
 *
 * The slugs decide which section a row belongs to, because a section root is a real page
 * with a real translated title and the trail is built from the same hierarchy. The groups
 * then label runs of rows inside that section. Two rules make those two structures agree:
 *
 * - A group that opens with a section root is labelled by that page's own row, so it gets
 *   no heading, above the row or inside the section. The fixture corpus wraps `guide/index`
 *   and its pages in a group called Guide; without this the sidebar reads Guide, Guide.
 * - A group whose pages fall in two sections is drawn once in each. A slug hierarchy cannot
 *   hold one heading over rows that live under two different parents, and splitting it is
 *   the honest rendering of the shape the author wrote.
 *
 * A group's pages are contiguous in nav order, because `nav.json` nests them, so a run of
 * rows naming the same group always lands under one heading.
 */
export function buildNav(input: {
	manifest: BundleManifest;
	site: DocsSiteConfig;
	locale: Locale;
	current: string;
	address: DocsAddress;
}): DocsNavNode[] {
	const source = input.manifest.sourceLocale;
	const visible = input.manifest.nav.filter((node) => node.hidden !== true);

	const nodeFor = (slug: string, parsed: ParsedSlug): DocsNavNode => {
		const record = input.manifest.pages[slug];
		const { label, locale: labelLocale } = labelOf(
			record?.locales[input.locale],
			record?.locales[source],
			input.locale,
			source,
		);
		const href = docsHrefFor(parsed, input.address);
		const current = slug === input.current;
		return isSectionRoot(parsed)
			? { kind: 'section', slug, label, labelLocale, href, current, items: [] }
			: { kind: 'doc', slug, label, labelLocale, href, current };
	};

	const drawings = new Map<string, number>();
	const groupFor = (id: string): DocsNavNode & { kind: 'group' } => {
		const labels = input.manifest.navGroups?.[id];
		// A label covers every language the bundle publishes, and a site can serve more than
		// that: a language it added after this version was labelled shows the source's pages
		// under a notice, and the source's headings over them. The id is the last resort: a
		// row under a heading with no words is the worse failure.
		const own = labels?.[input.locale];
		const label = own ?? labels?.[source] ?? id;
		const occurrence = drawings.get(id) ?? 0;
		drawings.set(id, occurrence + 1);
		return {
			kind: 'group',
			id,
			occurrence,
			label,
			labelLocale: own === undefined ? source : input.locale,
			items: [],
		};
	};

	// The rows under one parent, descending into the group chain. Only the last row can be
	// the open group, because a group's pages are contiguous.
	const place = (items: DocsNavNode[], groups: readonly string[], node: DocsNavNode): void => {
		const [head, ...rest] = groups;
		if (head === undefined) {
			items.push(node);
			return;
		}
		const last = items.at(-1);
		if (last !== undefined && last.kind === 'group' && last.id === head) {
			place(last.items, rest, node);
			return;
		}
		const group = groupFor(head);
		items.push(group);
		place(group.items, rest, node);
	};

	const roots: DocsNavNode[] = [];
	const sections = new Map<
		string,
		{ node: DocsNavNode & { kind: 'section' }; groups: readonly string[] }
	>();

	// The groups left to draw inside a parent, once the ones the parent itself sits in are
	// taken off the front.
	const within = (groups: readonly string[], outer: readonly string[]): readonly string[] => {
		let shared = 0;
		while (shared < outer.length && groups[shared] === outer[shared]) shared += 1;
		return shared === outer.length ? groups.slice(shared) : groups;
	};

	const opened = new Set<string>();
	for (const entry of visible) {
		const parsed = requireSlug(entry.slug, 'buildNav');
		const node = nodeFor(entry.slug, parsed);
		const groups = entry.groups ?? [];
		// The groups this row is the first visible row of. They are always the innermost,
		// because an outer group that was already open has had a row before this one.
		const opening = groups.filter((id) => !opened.has(id));
		for (const id of opening) opened.add(id);
		const drawn =
			node.kind === 'section' ? groups.slice(0, groups.length - opening.length) : groups;
		const key = parsed.section.join('/');
		// A section root nests under its own parent, so `guide/index` sits at the root and a
		// deeper `guide/setup/index` sits inside `guide`. Any other page sits in its section.
		const parentKey =
			node.kind === 'section'
				? parsed.section.length === 0
					? undefined
					: parsed.section.slice(0, -1).join('/')
				: key;
		const parent = parentKey === undefined ? undefined : sections.get(parentKey);
		if (parent === undefined) place(roots, drawn, node);
		else place(parent.node.items, within(drawn, parent.groups), node);
		if (node.kind === 'section') sections.set(key, { node, groups });
	}

	return roots;
}

/** Previous and next in reading order, hidden pages skipped. */
export function pagerFor(
	manifest: BundleManifest,
	locale: Locale,
	current: string,
	address: DocsAddress,
): { previous?: DocsPager; next?: DocsPager } {
	const order = manifest.nav.filter((node) => node.hidden !== true).map((node) => node.slug);
	const at = order.indexOf(current);
	// A hidden page has no place in the order, so it gets neither neighbour rather than
	// the two that would have surrounded it. `nav.ts` says a hidden page stays out of
	// prev/next, and half of prev/next is not out of it.
	if (at < 0) return {};
	const source = manifest.sourceLocale;
	const entry = (slug: string | undefined): DocsPager | undefined => {
		if (slug === undefined) return undefined;
		const record = manifest.pages[slug];
		const { label, locale: labelLocale } = labelOf(
			record?.locales[locale],
			record?.locales[source],
			locale,
			source,
		);
		return { title: label, labelLocale, href: docsHref({ ...address, slug }) };
	};
	const previous = entry(order[at - 1]);
	const next = entry(order[at + 1]);
	return {
		...(previous === undefined ? {} : { previous }),
		...(next === undefined ? {} : { next }),
	};
}

/** The trail from the docs home down to this page's parent. */
export function breadcrumbFor(
	manifest: BundleManifest,
	locale: Locale,
	slug: ParsedSlug,
	address: DocsAddress,
): DocsCrumb[] {
	const source = manifest.sourceLocale;
	const crumbs: DocsCrumb[] = [];
	let parent = slugParent(slug);
	while (parent !== undefined) {
		const wire = [...parent.section, 'index'].join('/');
		const record = manifest.pages[wire];
		if (record !== undefined) {
			const { label, locale: labelLocale } = labelOf(
				record.locales[locale],
				record.locales[source],
				locale,
				source,
			);
			crumbs.unshift({ label, labelLocale, href: docsHrefFor(parent, address) });
		}
		parent = slugParent(parent);
	}
	return crumbs;
}

/**
 * The word for the mount in the reader's language: the site's own when its config has one,
 * and this package's word for documentation in that language otherwise.
 */
export function navLabelFor(site: DocsSiteConfig, locale: Locale): string {
	return site.navLabel[locale] ?? uiString(locale, 'treeLabel');
}

export async function docsRoute(input: DocsRouteInput): Promise<DocsRouteResult> {
	if (input.manifest.ast !== AST_VERSION) return { ok: false, reason: 'unsupported-ast' };

	const latest = input.site.versions.find((entry) => entry.default === true);
	if (latest === undefined) return { ok: false, reason: 'no-such-version' };
	if (input.pinned !== undefined && !input.site.versions.some((v) => v.label === input.pinned)) {
		return { ok: false, reason: 'no-such-version' };
	}

	const address: DocsAddress = {
		basePath: input.site.basePath,
		locale: input.locale,
		...(input.pinned === undefined ? {} : { version: input.pinned }),
	};

	const redirect = input.manifest.redirects[input.slug];
	if (redirect !== undefined) {
		return { ok: false, reason: 'redirect', to: docsHref({ ...address, slug: redirect }) };
	}

	const record = input.manifest.pages[input.slug];
	// Refused when the bundle has it and the site config does not. The config is what the
	// route rows and the sitemap are built from, so a page served here and absent there is
	// an address nothing routes to and nothing lists. `pageSkew` is what names the state
	// at build time; here it is simply not a page this mount serves.
	if (record === undefined || !input.site.pages.includes(input.slug)) {
		return { ok: false, reason: 'no-such-page' };
	}

	const source = input.manifest.sourceLocale;
	const served = servedLocale(record, input.locale, source);
	if (record.locales[served] === undefined) return { ok: false, reason: 'no-such-page' };

	const payload = await input.load(served, input.slug);
	if (!looksLikePage(payload)) return { ok: false, reason: 'bad-payload' };
	if (payload.ast !== AST_VERSION) return { ok: false, reason: 'unsupported-ast' };

	const parsed = requireSlug(input.slug, 'docsRoute');
	const notice = translationNotice(payload, input.locale);
	const servedRecord = record.locales[served] as PageLocaleRecord;
	const pinned = input.pinned !== undefined && input.pinned !== latest.label;

	const data: DocsPageData = {
		page: payload,
		locale: input.locale,
		shell: shellStrings(input.locale),
		sourceLocale: source,
		address,
		bundleBase: input.bundleBase,
		version: { label: input.pinned ?? latest.label, pinned, latest: latest.label },
		notice,
		navLabel: navLabelFor(input.site, input.locale),
		nav: buildNav({
			manifest: input.manifest,
			site: input.site,
			locale: input.locale,
			current: input.slug,
			address,
		}),
		breadcrumb: breadcrumbFor(input.manifest, input.locale, parsed, address),
		...pagerFor(input.manifest, input.locale, input.slug, address),
		aliases: aliasMap(payload),
		// The reader's own index when the bundle has one, and the source locale's
		// otherwise. A search box that returned nothing because the index for this language
		// was never built is the silent failure the header comparison exists to make loud,
		// one level up.
		searchLocale: input.manifest.search[input.locale] !== undefined ? input.locale : source,
		updatedAt: servedRecord.updatedAt,
		// Omitted rather than undefined, the wire formats' convention for absence, so the page
		// data of an older bundle is byte for byte what it was before the field existed.
		...(servedRecord.createdAt === undefined ? {} : { createdAt: servedRecord.createdAt }),
		rawHref: docsRawHref({ basePath: input.site.basePath, locale: input.locale, slug: input.slug }),
		...(input.edit === undefined
			? {}
			: {
					editUrl: `${input.edit.repo}/edit/${input.edit.branch}/${input.edit.root}/${payload.sourceFile}`,
				}),
	};

	return { ok: true, seo: seoFor(notice, pinned, indexableLanguages(record)), data };
}
