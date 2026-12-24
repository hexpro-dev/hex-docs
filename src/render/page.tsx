/**
 * The shell: everything on a documentation page that is not the document.
 *
 * ## What it deliberately does not render
 *
 * There is no `<main>`. Both consumers' `root.tsx` already renders one, and two `main`
 * elements is an authoring error a screen reader reports as such. That is a contract point
 * for the install rather than a detail, and `test/render/shell.test.tsx` (its `landmarks` block) asserts the
 * absence with a planted positive control, because "there is no main" is satisfied by a
 * broken matcher and by a component that rendered nothing at all.
 *
 * The shell owns the only `h1`, which is why `HeadingDepth` starts at 2 and why a source
 * file that keeps its own `# Title` is a compile error. The consuming route must not render
 * a heading above the docs outlet; there is no `headingOffset` and there should not be one,
 * because two competing titles is a content problem rather than a rendering one.
 *
 * ## Four navigation landmarks, four names
 *
 * The tree, the table of contents, the breadcrumb and the pager are all `nav`. Without
 * distinct accessible names a screen reader's landmark list reads "navigation, navigation,
 * navigation, navigation" alongside whatever the surrounding site already has. All four
 * names come from the reader's own strings, so they are translated rather than English on
 * every page that is not.
 *
 * ## The table of contents comes from `page.headings`, and the anchors come from the body
 *
 * These are not the same list and neither substitutes for the other. The compiler filters
 * `headings` to the depths a table of contents should show: `en/guide/troubleshooting` has
 * seven headings in its body and six in `headings`, and the missing one is a depth-4
 * heading that is still a real anchor somebody can link to. Building the table of contents
 * from the body shows what the compiler deliberately filtered; building the anchors from
 * `headings` leaves that heading unlinkable.
 */

import {
	useMemo,
	useRef,
	useState,
	type ReactElement,
	type ReactNode,
	type RefObject,
} from 'react';

import { isPositionedFigureKind } from '../contracts/ast.js';
import type { DocsByline } from '../contracts/host.js';
import type { Locale } from '../contracts/locales.js';
import { directionOf } from '../contracts/locales.js';
import type { PageHeading } from '../contracts/page.js';
import type { DocsTranslationNotice } from '../contracts/site.js';
import { docsHref } from '../site/address.js';
import { contentMark, interfaceMark, type LangMark } from '../site/direction.js';
import { IDS, navGroupId } from '../site/ids.js';
import type { DocsNavNode, DocsPageData } from '../site/route.js';
import { shellDate, shellPlural, shellText, type ShellStrings, type UiKey } from '../ui/shell.js';
import {
	closeOnLink,
	escapeCloses,
	openTree,
	revealCurrent,
	useAliasScroll,
	useHydrated,
	useCloseOnFocusElsewhere,
	useCloseOnNavigate,
	useDocsEvents,
	useHeadingSpy,
	useNavigationAnnounce,
	useReducedMotion,
} from './client.js';
import type { DocsLinkComponent } from './context.js';
import { PlainLink, renderBlocks } from './nodes.js';
import { DocsSearch } from './search.js';

/**
 * Slots a consumer fills, all optional.
 *
 * `<DocsPage {...data} />` with none of them renders a complete, accessible, correctly
 * themed page. `backdrop` is the one that earns its place rather than being symmetry: it
 * is how a consumer puts its own shader behind the article without this package importing
 * anything from it, and the geometry that makes it work is in the stylesheet.
 */
export interface DocsChrome {
	header?: ReactNode;
	footer?: ReactNode;
	treeTop?: ReactNode;
	treeBottom?: ReactNode;
	pageFooter?: ReactNode;
	/** Rendered behind everything, sticky, with no pointer events. */
	backdrop?: ReactNode;
}

export interface DocsPageProps extends DocsPageData {
	/** The consumer's router link. A plain anchor when absent, which is a working site. */
	Link?: DocsLinkComponent;
	/** A class the consuming site already defines, for its own per-app accent. */
	themeClass?: string;
	chrome?: DocsChrome;
	/**
	 * How a date is written, given the stored timestamp and the reader's language.
	 *
	 * The default is `shellDate`, a hand-written pattern and month table per language, and not
	 * `Intl.DateTimeFormat`, which answers from whatever ICU the runtime was built with, so a
	 * server on one Node and a browser on another can produce different text for the same date:
	 * a hydration mismatch on a string the reader sees. A consumer that already has a date
	 * formatter its site agrees with passes it here.
	 */
	formatDate?: (iso: string, locale: Locale) => string;
	/**
	 * Who the documentation is by, named first in the bar under the title in the reader's
	 * wording for "by": "By Hex Pro", "Par Hex Pro", "من إعداد Hex Pro". The host's to give,
	 * because a page cannot declare its author (`DocsByline` says why). Absent, or with an
	 * empty name, the bar is exactly what it was without it.
	 */
	byline?: DocsByline;
}

export function DocsPage(props: DocsPageProps): ReactElement {
	const Link = props.Link ?? PlainLink;
	const formatDate = props.formatDate ?? ((iso: string): string => shellDate(props.shell, iso));
	const root = useRef<HTMLDivElement | null>(null);
	const article = useRef<HTMLElement | null>(null);
	const live = useRef<HTMLParagraphElement | null>(null);
	const treeDisclosure = useRef<HTMLDetailsElement | null>(null);
	const tocDisclosure = useRef<HTMLDetailsElement | null>(null);
	const pageMenu = useRef<HTMLDetailsElement | null>(null);
	const foot = useRef<HTMLDivElement | null>(null);
	const emit = useDocsEvents(root);
	const reduced = useReducedMotion();

	const page = props.page;
	/**
	 * What every piece of the shell's own text inside the article carries.
	 *
	 * The article is labelled with the language its words are in, so on a fallback everything
	 * the shell renders inside it inherits the wrong answer: the notice, the reading estimate,
	 * the edit link, the breadcrumb and the pager are in the reader's language and would be
	 * announced as the page's and laid out in the page's direction. Drop this and an Arabic
	 * notice inside an English article paints its final full stop before its first word.
	 */
	const chrome: LangMark = interfaceMark(props.locale, page.locale);
	const body: LangMark = contentMark(props.locale, page.locale);
	const context = useMemo(
		() => ({
			locale: props.locale,
			shell: props.shell,
			contentLocale: page.locale,
			address: props.address,
			bundleBase: props.bundleBase,
			Link,
			emit,
		}),
		[props.locale, props.shell, page.locale, props.address, props.bundleBase, Link, emit],
	);

	const active = useHeadingSpy(page.headings, emit, reduced);
	const activeText = page.headings.find((heading) => heading.id === active)?.text;
	useAliasScroll(props.aliases, reduced);
	// The whole address, so a move between two mounts or two versions of one slug counts as the
	// navigation it is. `props.address` never carries an anchor, so a jump within the page does not.
	useCloseOnNavigate(docsHref({ ...props.address, slug: page.slug }), [
		treeDisclosure,
		tocDisclosure,
		pageMenu,
	]);
	useCloseOnFocusElsewhere(pageMenu, pageMenu);
	useCloseOnFocusElsewhere(tocDisclosure, foot);
	useNavigationAnnounce(
		page.slug,
		page.title,
		shellText(props.shell, 'pageLoaded', { title: page.title }),
		emit,
		article,
		live,
	);

	return (
		<div
			id={IDS.root}
			ref={root}
			className={props.themeClass === undefined ? 'hx-root' : `hx-root ${props.themeClass}`}
			data-hx-project={page.project}
			// Read by a consumer's own effects so they can make the same decision without
			// asking again. No rule in this package's stylesheet may select on it: it is
			// false for the whole first paint, and the real gate is the media query.
			data-reduced={reduced ? 'true' : 'false'}
			dir={directionOf(props.locale)}
		>
			<a className="hx-skip" href={`#${IDS.content}`}>
				{shellText(props.shell, 'skipToContent')}
			</a>
			{props.chrome?.backdrop}
			{props.chrome?.header}
			<div className="hx-layout">
				<nav
					id={IDS.tree}
					className="hx-tree"
					aria-label={props.navLabel}
					onKeyDown={escapeCloses(treeDisclosure)}
				>
					{props.chrome?.treeTop}
					{/*
					 * Keyed by the index it reads. A host's language menu keeps this shell mounted,
					 * and a search that outlived the change would go on answering from the last
					 * language's index, or go on saying that one could not be loaded.
					 */}
					<DocsSearch
						key={`${props.bundleBase}/${props.searchLocale}`}
						locale={props.locale}
						shell={props.shell}
						searchLocale={props.searchLocale}
						address={props.address}
						bundleBase={props.bundleBase}
						Link={Link}
						emit={emit}
					/>
					{/*
					 * The phone's Pages control. The list is the details' next sibling rather than
					 * its content, because a closed <details> hides its content in every browser and
					 * no stylesheet can open it: inside, the tree would be closed on desktop too.
					 * The summary is display: none outside the phone block.
					 *
					 * `open` is the reader's and never React's, so a disclosure opened before the
					 * script arrived stays open through hydration. React's development build still
					 * reports the attribute it finds and did not render as a mismatch, on every
					 * such page load, which is what `suppressHydrationWarning` is for. It reaches
					 * this element's own attributes and nothing below it.
					 */}
					<details
						ref={treeDisclosure}
						className="hx-tree-disclosure"
						onToggle={revealCurrent}
						suppressHydrationWarning
					>
						<summary className="hx-tree-summary">{shellText(props.shell, 'pages')}</summary>
					</details>
					<NavList nodes={props.nav} locale={props.locale} Link={Link} />
					{props.chrome?.treeBottom}
				</nav>

				<article
					id={IDS.content}
					ref={article}
					className="hx-article"
					tabIndex={-1}
					aria-labelledby={IDS.title}
					// The article carries the locale it is actually in. Labelling an English
					// fallback `lang="ja"` tells a screen reader to read English words with
					// Japanese phonetics and a translation tool that the job is done.
					{...body}
				>
					{props.breadcrumb.length === 0 ? null : (
						// The trail is the interface's furniture, the same rows the sidebar carries,
						// and its accessible name is a string from the table, so the landmark itself
						// carries the reader's language and runs the reader's way.
						//
						// Its labels do not. Each is another page's title, in the reader's language
						// where that page is translated and in the source's where it is not, and
						// `labelLocale` is the route saying which. Marking the landmark alone, which
						// is what shipped, declared four English page titles on hex-web's Arabic
						// architecture page to be Arabic; a label ending in a neutral character then
						// paints that character before its first word, which is the reading the
						// translation notice was fixed for.
						//
						// The mark sits on a span inside the link rather than on the link, so a label
						// in the other language reads the other way without moving the row it is in.
						<nav
							id={IDS.breadcrumb}
							className="hx-breadcrumb"
							aria-label={shellText(props.shell, 'breadcrumbLabel')}
							{...chrome}
						>
							<ol>
								{props.breadcrumb.map((crumb) => (
									<li key={crumb.href}>
										<Link to={crumb.href}>
											<span {...contentMark(props.locale, crumb.labelLocale)}>{crumb.label}</span>
										</Link>
									</li>
								))}
							</ol>
						</nav>
					)}

					<VersionBanner
						shell={props.shell}
						version={props.version}
						address={props.address}
						slug={page.slug}
						Link={Link}
						mark={chrome}
					/>
					<TranslationNotice
						locale={props.locale}
						shell={props.shell}
						sourceLocale={props.sourceLocale}
						notice={props.notice}
						address={props.address}
						slug={page.slug}
						formatDate={formatDate}
						Link={Link}
						mark={chrome}
					/>

					<h1 id={IDS.title} className="hx-title">
						{page.title}
					</h1>
					{/*
					 * The bar is a box and carries no mark: its words do. The page menu sits at the
					 * bar's inline end through its own auto margin, and an auto margin resolves in the
					 * item's own direction, so a `dir` on the menu would move it to the other end of an
					 * Arabic page serving an English fallback, which is the Copy button's defect.
					 */}
					<div className="hx-page-bar">
						<p className="hx-meta" {...chrome}>
							{props.byline === undefined || props.byline.name.trim() === '' ? null : (
								<span className="hx-byline">
									{withNode(
										props.shell,
										'byline',
										'name',
										// The name is the host's and its direction is its own. `bdi` isolates it and
										// takes its direction from its first strong character, so a Latin name in an
										// Arabic bar reads left to right inside the sentence, and a name ending in a
										// full stop or a bracket keeps it at its own end instead of having the bidi
										// algorithm paint it before the first letter. No `lang`: a trading name is
										// the same name in every language, which is what the licence name beside it
										// assumes too.
										<bdi>
											{props.byline.href === undefined ? (
												props.byline.name
											) : (
												<a href={props.byline.href} rel="author">
													{props.byline.name}
												</a>
											)}
										</bdi>,
									)}
								</span>
							)}
							<span>{shellPlural(props.shell, 'readingTime', page.reading.minutes)}</span>
							<span className="hx-updated">
								{withNode(
									props.shell,
									'lastUpdated',
									'date',
									<time dateTime={props.updatedAt.slice(0, 10)}>
										{formatDate(props.updatedAt, props.locale)}
									</time>,
								)}
							</span>
							{props.editUrl === undefined ? null : (
								<a className="hx-edit" href={props.editUrl}>
									{shellText(props.shell, 'editPage')}
								</a>
							)}
						</p>
						<PageMenu
							disclosure={pageMenu}
							shell={props.shell}
							rawHref={props.rawHref}
							rawUrl={props.rawUrl}
							emit={emit}
							live={live}
							mark={chrome}
						/>
					</div>

					{/*
					 * Marked when the body holds a figure beside the text, which is what makes the
					 * column a container the stylesheet floats figures in. Top level only, because
					 * the parser allows those figures nowhere else. Absent rather than empty on every
					 * other page, so their markup is what it always was.
					 */}
					<div
						className="hx-prose"
						data-positioned={
							page.body.some(
								(block) => block.type === 'figure' && isPositionedFigureKind(block.kind),
							)
								? ''
								: undefined
						}
					>
						{renderBlocks(page.body, context)}
					</div>

					{props.chrome?.pageFooter}

					{props.previous === undefined && props.next === undefined ? null : (
						// Previous and Next are the table's words and the landmark carries the reader's
						// language for them. The titles beside them are the neighbouring pages' own,
						// so each carries `labelLocale` on its own span. Never on the link: `.hx-next`
						// is a flex item with `margin-inline-start: auto` and `text-align: end`, and a
						// `dir` on it resolves both in the link's direction rather than the pager's,
						// which puts Next on the wrong side of an Arabic page. The `fallback-interface`
						// probe measures exactly that.
						<nav
							id={IDS.pager}
							className="hx-pager"
							aria-label={shellText(props.shell, 'pagerLabel')}
							{...chrome}
						>
							{props.previous === undefined ? null : (
								<Link to={props.previous.href} className="hx-prev">
									<span className="hx-pager-kind">{shellText(props.shell, 'previous')}</span>
									<span
										className="hx-pager-title"
										{...contentMark(props.locale, props.previous.labelLocale)}
									>
										{props.previous.title}
									</span>
								</Link>
							)}
							{props.next === undefined ? null : (
								<Link to={props.next.href} className="hx-next">
									<span className="hx-pager-kind">{shellText(props.shell, 'next')}</span>
									<span
										className="hx-pager-title"
										{...contentMark(props.locale, props.next.labelLocale)}
									>
										{props.next.title}
									</span>
								</Link>
							)}
						</nav>
					)}
					{props.licence === undefined ? null : (
						<p className="hx-licence" {...chrome}>
							{withNode(
								props.shell,
								'licensedUnder',
								'licence',
								<a href={props.licence.url} rel="license">
									{props.licence.name}
								</a>,
							)}
						</p>
					)}
				</article>

				{/*
				 * The phone's bar, on every page, because the Pages link in it is how a reader
				 * mid-article reaches the tree. It generates no box on desktop, so the table of
				 * contents is the grid item it always was.
				 */}
				<div ref={foot} className="hx-foot" onKeyDown={escapeCloses(tocDisclosure, 'container')}>
					{page.toc && page.headings.length > 0 ? (
						<nav id={IDS.toc} className="hx-toc" aria-labelledby={IDS.tocHeading}>
							<p id={IDS.tocHeading} className="hx-toc-heading">
								{shellText(props.shell, 'tocLabel')}
							</p>
							{/*
							 * The desktop heading above is the landmark's name, and one of the two
							 * labels is always display: none. The summary carries its own because it
							 * is focusable and toggles, which an inert heading cannot. The current
							 * heading is empty in the server's markup, because the spy has no answer
							 * there, so the bar never repeats the page title.
							 *
							 * The heading is the article's text inside the interface's chrome, so it
							 * carries the article's `lang` and `dir` when those differ, as the article
							 * does. Without them an English heading on an Arabic page is read with
							 * Arabic phonetics, and laid out right to left in a line that clips at its
							 * inline end: measured at 390px, the bar showed the tail of a long heading
							 * with its first words cut off and a question mark drawn before them.
							 */}
							<details
								ref={tocDisclosure}
								className="hx-toc-disclosure"
								onToggle={revealCurrent}
								suppressHydrationWarning
							>
								<summary className="hx-toc-summary">
									<span className="hx-toc-where">
										<span className="hx-toc-summary-label">
											{shellText(props.shell, 'tocLabel')}
										</span>
										<span className="hx-toc-here" {...body}>
											{activeText}
										</span>
									</span>
								</summary>
							</details>
							{/*
							 * The outline is the article's own headings, so the whole list carries the
							 * article's language. On the list and not on each link, which is the one
							 * place the rule that marks the words rather than the box does not apply:
							 * every row here is in the same language, and the box is what has to
							 * mirror, because `.hx-toc-item[data-depth]` indents with
							 * `padding-inline-start` and the current-item bar is drawn on the inline
							 * start. Both belong on the side these words are read from.
							 *
							 * The bar's copy of the current heading above carries the same mark and did
							 * from the start; the list of the same headings did not. Measured at 1280px
							 * on hex-web's Arabic address of an English page, an English heading in the
							 * outline was laid out right to left and hugged the trailing edge with
							 * 121px of empty space before it.
							 */}
							<ol className="hx-toc-list" {...body} onClick={closeOnLink(tocDisclosure)}>
								{page.headings.map((heading) => (
									<TocEntry key={heading.id} heading={heading} active={active} />
								))}
							</ol>
						</nav>
					) : null}
					<a
						className="hx-foot-pages"
						href={`#${IDS.tree}`}
						onClick={openTree(treeDisclosure, tocDisclosure)}
					>
						{shellText(props.shell, 'pages')}
					</a>
				</div>
			</div>
			{props.chrome?.footer}
			{/*
			 * The announcement region. `role="status"` is polite, so it never interrupts,
			 * and it is emptied a second after it speaks so an unrelated later update to
			 * the same node does not read the old sentence again.
			 */}
			<p id={IDS.live} ref={live} className="hx-sr" role="status" aria-live="polite" />
		</div>
	);
}

function TocEntry({
	heading,
	active,
}: {
	heading: PageHeading;
	active: string | undefined;
}): ReactElement {
	return (
		<li className="hx-toc-item" data-depth={heading.depth}>
			<a
				href={`#${heading.id}`}
				className="hx-toc-link"
				// `aria-current="true"`, not `"location"`. The location token is for a step in
				// a process; a heading the reader is inside is the current item of this list.
				{...(heading.id === active ? { 'aria-current': true as const } : {})}
			>
				{heading.text}
			</a>
		</li>
	);
}

/**
 * The sidebar, whose rows are the same list the trail and the pager draw from.
 *
 * `locale` is the reader's, and every row's label carries its own `labelLocale` where the
 * two differ. The mark is on a span inside the link rather than on the link, for the reason
 * the trail gives: the row's box belongs to a list that runs the reader's way, and the
 * current-item bar is an inset shadow with a `:dir(rtl)` mirror keyed on the element itself,
 * so a `dir` on the link would move the bar to the other edge of one row in the middle of a
 * list whose other rows keep theirs.
 */
function NavList({
	nodes,
	locale,
	Link,
	labelledBy,
}: {
	nodes: DocsNavNode[];
	locale: Locale;
	Link: DocsLinkComponent;
	labelledBy?: string;
}): ReactElement {
	return (
		<ol
			className="hx-tree-list"
			{...(labelledBy === undefined ? {} : { 'aria-labelledby': labelledBy })}
		>
			{nodes.map((node) =>
				node.kind === 'group' ? (
					// A label over its rows rather than a link, because a group is not a page. The
					// list names itself by the label, so a screen reader entering it hears which
					// group it is in, which is what a sighted reader gets from the heading above.
					<li key={`group:${node.id}:${node.occurrence}`} className="hx-tree-item hx-tree-group">
						<span id={navGroupId(node.id, node.occurrence)} className="hx-tree-group-label">
							<span {...contentMark(locale, node.labelLocale)}>{node.label}</span>
						</span>
						<NavList
							nodes={node.items}
							locale={locale}
							Link={Link}
							labelledBy={navGroupId(node.id, node.occurrence)}
						/>
					</li>
				) : (
					<li key={node.slug} className="hx-tree-item">
						<Link
							to={node.href}
							className={node.kind === 'section' ? 'hx-tree-section' : 'hx-tree-link'}
							{...(node.current ? { 'aria-current': 'page' as const } : {})}
						>
							<span {...contentMark(locale, node.labelLocale)}>{node.label}</span>
						</Link>
						{node.kind === 'section' && node.items.length > 0 ? (
							<NavList nodes={node.items} locale={locale} Link={Link} />
						) : null}
					</li>
				),
			)}
		</ol>
	);
}

function VersionBanner({
	shell,
	version,
	address,
	slug,
	Link,
	mark,
}: {
	shell: ShellStrings;
	version: DocsPageData['version'];
	address: DocsPageData['address'];
	slug: string;
	Link: DocsLinkComponent;
	/** The reader's language, where the article's is not it. Every word here is from the table. */
	mark: LangMark;
}): ReactElement | null {
	if (!version.pinned) return null;
	// The same page at the default version, not the docs home. A reader who pinned 1.0.0
	// and clicked through to the current version wants the page they were reading; sending
	// them to the index makes them find it again, which is why the slug is threaded here.
	const latest = docsHref({ ...address, version: undefined, slug });
	return (
		<aside className="hx-banner" data-banner="version" {...mark}>
			<p>{shellText(shell, 'versionPinned', { version: version.label })}</p>
			<Link to={latest}>{shellText(shell, 'versionLatest', { version: version.latest })}</Link>
		</aside>
	);
}

function TranslationNotice({
	locale,
	shell,
	sourceLocale,
	notice,
	address,
	slug,
	formatDate,
	Link,
	mark,
}: {
	locale: Locale;
	shell: ShellStrings;
	sourceLocale: Locale;
	notice: DocsTranslationNotice;
	address: DocsPageData['address'];
	slug: string;
	formatDate: (iso: string, locale: Locale) => string;
	Link: DocsLinkComponent;
	/**
	 * The reader's language, where the article's is not it.
	 *
	 * This is the notice that most needs it, because its `fallback` state is the only thing on
	 * the page that cannot appear except on an article in another language. The `stale` state
	 * is the opposite case and is exactly why this is a mark and not an unconditional pair: a
	 * stale translation is a real translation, the article is already in the reader's language,
	 * and the mark is empty.
	 */
	mark: LangMark;
}): ReactElement | null {
	if (notice.state === 'current') return null;
	// The consumer's link, like every other docs link, although this is the one that changes
	// the reader's language. That changes the document's `lang` and `dir`, which the shell
	// does not own: both consumers' root renders `<html lang dir>` from its own loader data
	// and revalidates root on every pathname change, and hex-web's language picker already
	// changes language with a client-side navigation. Measured in the step 8 review: a
	// router navigation from an Arabic docs page to its English address flipped `<html>` and
	// `.hx-root` to `lang="en" dir="ltr"`. A plain anchor here used to force the one full
	// document load on the page, for a reason neither consumer had. A consumer whose root
	// did not revalidate would be wrong for its own picker first, and the fix belongs there.
	const sourceHref = docsHref({ ...address, locale: sourceLocale, slug });
	return (
		<aside className="hx-banner" data-banner={notice.state} {...mark}>
			<p>
				{notice.state === 'stale'
					? shellText(shell, 'noticeStale', { date: formatDate(notice.sourceUpdated, locale) })
					: shellText(shell, 'noticeFallback', {
							language: shell.language,
						})}
			</p>
			<Link to={sourceHref}>{shellText(shell, 'noticeReadEnglish')}</Link>
		</aside>
	);
}

/**
 * An interface string with one token filled by an element rather than a string: a `<time>` or
 * a link. The template decides where the element goes, because word order is the translator's,
 * and "Last updated {date}" may put the date first in another language.
 */
function withNode(shell: ShellStrings, key: UiKey, token: string, node: ReactElement): ReactNode[] {
	const [before, after] = shell.ui[key].split(`{${token}}`) as [string, string];
	return [before, <span key="node">{node}</span>, after].filter((part) => part !== '');
}

/**
 * The page menu: the page's Markdown, copied or opened, and the page handed to an assistant.
 *
 * A native disclosure, so the keyboard, the summary's role and its expanded state are the
 * browser's, and the list is in the document for a reader with no script. Escape closes it and
 * puts focus back on the summary, and focus moving anywhere outside it closes it, which are the
 * two rules the outline already keeps.
 *
 * Copy fetches the same-origin `.md`, which `connect-src 'self'` allows, and writes it to the
 * clipboard. Through a `ClipboardItem` holding the fetch's promise where the browser has one,
 * because Safari refuses a clipboard write that arrives after an await and is no longer tied to
 * the click that asked for it, and through `writeText` after the fetch where it has not. The
 * result is announced in the shell's polite live region, so it is heard without moving focus.
 * The button is disabled until the page is interactive, for the reason the code block's is.
 *
 * The two assistant links are drawn only when the server knows the page's absolute address,
 * because a prompt naming a root-relative path means nothing to a service on another site. They
 * are plain links, which is a navigation, so the host's Content Security Policy is untouched.
 */
function PageMenu({
	disclosure,
	shell,
	rawHref,
	rawUrl,
	emit,
	live,
	mark,
}: {
	disclosure: RefObject<HTMLDetailsElement | null>;
	shell: ShellStrings;
	rawHref: string;
	rawUrl: string | undefined;
	emit: ReturnType<typeof useDocsEvents>;
	live: RefObject<HTMLParagraphElement | null>;
	/** The reader's language, where the article's is not it. On each label, never on a box. */
	mark: LangMark;
}): ReactElement {
	const hydrated = useHydrated();
	const [copied, setCopied] = useState(false);

	const announce = (message: string): void => {
		const region = live.current as HTMLParagraphElement;
		region.textContent = message;
		setTimeout(() => {
			region.textContent = '';
		}, 1000);
	};

	const copy = (): void => {
		const text = fetch(rawHref).then((response) => {
			if (!response.ok) throw new Error(String(response.status));
			return response.text();
		});
		const written =
			typeof ClipboardItem === 'function'
				? navigator.clipboard.write([
						new ClipboardItem({
							'text/plain': text.then((body) => new Blob([body], { type: 'text/plain' })),
						}),
					])
				: text.then((body) => navigator.clipboard.writeText(body));
		written.then(
			() => {
				setCopied(true);
				announce(shellText(shell, 'markdownCopied'));
				emit('hexdocs:copy', { kind: 'markdown' });
				setTimeout(() => setCopied(false), 2000);
			},
			() => announce(shellText(shell, 'markdownCopyFailed')),
		);
	};

	const prompt =
		rawUrl === undefined ? undefined : shellText(shell, 'askAboutPage', { url: rawUrl });
	const assistants: [UiKey, string][] =
		prompt === undefined
			? []
			: [
					['openInChatGpt', `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`],
					['openInClaude', `https://claude.ai/new?q=${encodeURIComponent(prompt)}`],
				];

	return (
		<details
			ref={disclosure}
			className="hx-page-menu"
			onKeyDown={escapeCloses(disclosure)}
			suppressHydrationWarning
		>
			<summary className="hx-page-menu-summary">
				<span {...mark}>{shellText(shell, 'pageMenu')}</span>
			</summary>
			<ul className="hx-page-menu-list">
				<li>
					<button type="button" className="hx-page-menu-item" disabled={!hydrated} onClick={copy}>
						<span {...mark}>{shellText(shell, copied ? 'copied' : 'copyMarkdown')}</span>
					</button>
				</li>
				<li>
					<a className="hx-page-menu-item" href={rawHref} type="text/markdown">
						<span {...mark}>{shellText(shell, 'viewMarkdown')}</span>
					</a>
				</li>
				{assistants.map(([key, href]) => (
					<li key={key}>
						<a className="hx-page-menu-item" href={href} target="_blank" rel="noopener noreferrer">
							<span {...mark}>{shellText(shell, key)}</span>
							<span className="hx-sr" {...mark}>
								{shellText(shell, 'externalLink')}
							</span>
						</a>
					</li>
				))}
			</ul>
		</details>
	);
}
