/**
 * The search trigger and the search dialog.
 *
 * The keyboard and focus model lives in `src/site/search-state.ts` and is asserted there;
 * this file is the markup, the effects that carry the reducer's decisions out, and the one
 * fetch. Splitting it that way is what makes "Escape returns focus to the trigger" a
 * transition a node test can check rather than something only a browser can see.
 *
 * ## The combobox pattern, spelled out
 *
 * `role="combobox"` on the input with `aria-expanded`, `aria-controls` and
 * `aria-activedescendant`; `role="listbox"` on the results and `role="option"` on each
 * row. Arrow keys move `aria-activedescendant`, never DOM focus, because focus leaving the
 * input would stop the reader typing, and a listbox the reader has to tab into is not a
 * combobox.
 *
 * ## Why a native `<dialog>`
 *
 * It gives the focus trap, the inert background and the Escape key without a line of code,
 * and every one of those written by hand is a place to get it wrong. The cost is that the
 * dialog's own Escape closes it without telling React, which is why `onClose` dispatches
 * the same action the close button does.
 *
 * The other cost is the one this file has to pay in code: a modal dialog does not dismiss
 * itself when the reader clicks the darkened page around it, and readers expect it to.
 * `onBackdrop` below is that click, and the reason it is not the `closedby` attribute is
 * written there.
 *
 * ## When the index is fetched
 *
 * On the first sign the reader intends to search: a pointer entering the trigger, focus
 * reaching it, or the shortcut. Never on page load. The index is the largest thing in the
 * bundle and most readers never search, so fetching it eagerly would be the biggest number
 * on the page for a feature most visits do not use.
 */

import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useReducer,
	useRef,
	type ReactElement,
} from 'react';

import type { Locale } from '../contracts/locales.js';
import { searchKey } from '../contracts/manifest.js';
import { PAGE_ROOT_ANCHOR, type SearchIndex } from '../contracts/search.js';
import { assertIndexCompatible, searchIndex } from '../search/query.js';
import { bundleUrl, docsHref, type DocsAddress } from '../site/address.js';
import { contentMark } from '../site/direction.js';
import { IDS, searchOptionId } from '../site/ids.js';
import {
	INITIAL_SEARCH,
	activeOptionId,
	opensSearch,
	searchReducer,
	type SearchState,
} from '../site/search-state.js';
import { shellPlural, shellText, type ShellStrings } from '../ui/shell.js';
import { useHydrated } from './client.js';
import type { DocsLinkComponent, EmitFn } from './context.js';

export interface SearchProps {
	/** The reader's interface language, which every string here is read in. */
	locale: Locale;
	/** Everything the shell says, in that language. */
	shell: ShellStrings;
	/** The locale whose index to fetch, which the route resolves against the manifest. */
	searchLocale: Locale;
	address: DocsAddress;
	bundleBase: string;
	Link: DocsLinkComponent;
	emit: EmitFn;
}

/** The number of results scored. Beyond this a reader refines the query rather than scrolls. */
const RESULT_LIMIT = 20;

/**
 * Whether a pointer event landed on the backdrop rather than on the dialog.
 *
 * Both halves are load bearing. A click on the backdrop has the dialog itself as its target,
 * because the backdrop is the dialog's own pseudo-element and there is no node under the
 * pointer to aim at, so the target is what rules out every click that landed on something
 * inside. But the dialog's own padding has the dialog as its target too, and a reader who
 * clicks the gap beside the input has not asked to leave, so the box is what tells those two
 * apart.
 *
 * This is not the `closedby` attribute, and the reason is not its support table. A browser
 * that honours `closedby="any"` would dismiss the dialog itself, before this ever ran, and
 * one that does not would fall through to this handler: the behaviour every reader gets
 * would then depend on their engine, and the path exercised by the tests and by the browser
 * pass would be the path nobody on a current Chrome or Safari takes. One handler is one
 * behaviour, measured once.
 */
function onBackdrop(
	event: { target: EventTarget | null; clientX: number; clientY: number },
	dialog: HTMLDialogElement | null,
): boolean {
	if (dialog === null || event.target !== dialog) return false;
	const box = dialog.getBoundingClientRect();
	return (
		event.clientX < box.left ||
		event.clientX > box.right ||
		event.clientY < box.top ||
		event.clientY > box.bottom
	);
}

export function DocsSearch(props: SearchProps): ReactElement {
	const Link = props.Link;
	const hydrated = useHydrated();
	const [state, dispatch] = useReducer(searchReducer, INITIAL_SEARCH);
	const dialog = useRef<HTMLDialogElement | null>(null);
	const input = useRef<HTMLInputElement | null>(null);
	const trigger = useRef<HTMLButtonElement | null>(null);
	const index = useRef<SearchIndex | null>(null);
	const loading = useRef(false);
	const options = useRef<(HTMLAnchorElement | null)[]>([]);
	/**
	 * What the reader picked, read once by `onClose`.
	 *
	 * There is exactly one exit from this dialog and it is the browser's `close` event.
	 * Every other path calls `close()` and lets that event do the work, because a dialog
	 * dismissed with Escape fires it whether we like it or not: a component that also
	 * dispatched on its own button would emit two `hexdocs:search-close` events for one
	 * close, and a consumer counting them would be counting wrong.
	 */
	const chose = useRef<string | null>(null);
	/**
	 * Whether the press that this click completes began on the backdrop.
	 *
	 * A `click` is dispatched at the common ancestor of where the press went down and where
	 * it came up, so a reader who selects the last word of a result and releases outside the
	 * dialog produces a click whose target is the dialog, at a point outside its box: exactly
	 * what a backdrop click looks like. Pairing the two ends is what tells a dismissal from a
	 * dragged selection, and without it the dialog closes out from under anybody who tries to
	 * copy a line out of it.
	 */
	const pressedBackdrop = useRef(false);

	const load = useCallback(() => {
		if (index.current !== null || loading.current) return;
		loading.current = true;
		dispatch({ type: 'loading' });
		void fetch(bundleUrl(props.bundleBase, searchKey(props.searchLocale)))
			.then((response) => (response.ok ? response.json() : Promise.reject(new Error('no index'))))
			.then((payload: SearchIndex) => {
				// Refused loudly rather than queried optimistically. Every failure in search
				// is silent: an index built with one tokeniser and scored with another
				// returns nothing, with no error, in one language.
				assertIndexCompatible(payload);
				index.current = payload;
				dispatch({ type: 'results', hits: [] });
			})
			.catch(() => dispatch({ type: 'failed' }));
	}, [props.bundleBase, props.searchLocale]);

	// The reducer says where focus should be; this carries it out and acknowledges, so the
	// decision stays in a pure function and the DOM call stays here.
	useEffect(() => {
		if (state.focus === 'input') input.current?.focus();
		if (state.focus === 'trigger') trigger.current?.focus();
		if (state.focus !== null) dispatch({ type: 'focused' });
	}, [state.focus]);

	useEffect(() => {
		const element = dialog.current;
		if (element === null) return;
		if (state.open && !element.open) element.showModal();
		if (!state.open && element.open) element.close();
	}, [state.open]);

	// A layout effect, so a query and its results reach the screen in one paint. Between the
	// two the state holds the new query with the old list, and for the first letter typed that
	// list is empty: painted, it is "no results" said about a query nobody has scored yet.
	useLayoutEffect(() => {
		if (!state.open) return;
		const current = index.current;
		if (current === null) return;
		const hits =
			state.query.trim() === '' ? [] : searchIndex(current, state.query, { limit: RESULT_LIMIT });
		dispatch({ type: 'results', hits });
	}, [state.open, state.query, state.status]);

	const emit = props.emit;
	const open = useCallback(() => {
		load();
		emit('hexdocs:search-open', {});
		dispatch({ type: 'open' });
	}, [load, emit]);

	// The `/` shortcut the trigger's hint promises. Listened for on the document rather than
	// on the trigger, because the reader is anywhere on the page when they press it, and
	// ignored while the dialog is already open so one open is one `hexdocs:search-open`.
	// `preventDefault` because the character would otherwise land in the input the dialog
	// is about to focus, and Firefox would open its own quick find first.
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent): void => {
			if (dialog.current?.open === true) return;
			const shortcut = opensSearch({
				key: event.key,
				isComposing: event.isComposing,
				metaKey: event.metaKey,
				ctrlKey: event.ctrlKey,
				altKey: event.altKey,
				target: event.target instanceof HTMLElement ? event.target : null,
			});
			if (!shortcut) return;
			event.preventDefault();
			open();
		};
		document.addEventListener('keydown', onKeyDown);
		return () => document.removeEventListener('keydown', onKeyDown);
	}, [open]);

	const dismiss = (slug: string | null): void => {
		chose.current = slug;
		dialog.current?.close();
	};

	return (
		<>
			<button
				ref={trigger}
				id={IDS.searchTrigger}
				type="button"
				className="hx-search-trigger"
				disabled={!hydrated}
				aria-haspopup="dialog"
				onPointerEnter={load}
				onFocus={load}
				onClick={open}
			>
				{shellText(props.shell, 'searchOpen')}
				<span className="hx-search-hint" aria-hidden="true">
					{shellText(props.shell, 'searchHint')}
				</span>
			</button>

			<dialog
				ref={dialog}
				id={IDS.searchDialog}
				className="hx-search"
				aria-label={shellText(props.shell, 'searchPlaceholder')}
				onPointerDown={(event) => {
					pressedBackdrop.current = onBackdrop(event, dialog.current);
				}}
				onClick={(event) => {
					// Read and cleared together, so a press that never became a click here cannot
					// leave the flag set for the next one. `dismiss` rather than `dispatch`,
					// because this is one more path into the single exit and not a second exit
					// beside it: it calls `close()` and the browser's own event does the rest.
					const pressed = pressedBackdrop.current;
					pressedBackdrop.current = false;
					if (pressed && onBackdrop(event, dialog.current)) dismiss(null);
				}}
				onClose={() => {
					// The single exit. Escape, the backdrop, the close button and choosing a
					// result all arrive here, so there is one event per close and one place
					// that decides what `chose` was.
					const picked = chose.current;
					chose.current = null;
					props.emit('hexdocs:search-close', { query: state.query, chose: picked });
					dispatch({ type: 'close', chose: picked });
				}}
			>
				<div className="hx-search-bar">
					<input
						ref={input}
						id={IDS.searchInput}
						type="text"
						className="hx-search-input"
						role="combobox"
						autoComplete="off"
						aria-expanded={state.results.length > 0}
						aria-controls={IDS.searchResults}
						aria-activedescendant={activeOptionId(state, searchOptionId)}
						aria-label={shellText(props.shell, 'searchPlaceholder')}
						// The index is asked for before the dialog opens, so it can have failed by
						// then, and a live region is not announced for what it held when it appeared.
						// The input is where focus goes, so its description is what gets read.
						aria-describedby={state.status === 'failed' ? IDS.searchStatus : undefined}
						placeholder={shellText(props.shell, 'searchPlaceholder')}
						value={state.query}
						onChange={(event) => dispatch({ type: 'query', value: event.target.value })}
						onKeyDown={(event) => {
							if (event.key === 'ArrowDown') {
								event.preventDefault();
								dispatch({ type: 'move', delta: 1 });
							}
							if (event.key === 'ArrowUp') {
								event.preventDefault();
								dispatch({ type: 'move', delta: -1 });
							}
							if (event.key === 'Enter') {
								const hit = state.results[state.active];
								if (hit !== undefined) {
									event.preventDefault();
									chose.current = hit.doc.slug;
									// Click the row's own link rather than navigating here. The
									// consumer's router owns navigation and this package cannot
									// import it, so the only honest way to follow a result is to
									// activate the element that already knows how.
									options.current[state.active]?.click();
								}
							}
						}}
					/>
					<button type="button" className="hx-search-close" onClick={() => dismiss(null)}>
						{shellText(props.shell, 'searchClose')}
					</button>
				</div>

				<p
					id={IDS.searchStatus}
					className={isStatusShown(state) ? 'hx-search-status' : 'hx-sr'}
					role="status"
				>
					{statusText(state, props.shell)}
				</p>

				{/*
				 * Every row here is a title and a heading out of one index, and the index is
				 * not always the reader's: `docsRoute` falls back to the source locale when the
				 * bundle carries no index for the language asked for, which is the day-one state
				 * of an English-only project. So the list carries the language its rows are
				 * actually in, and the dialog's own furniture, the input, the close button and
				 * the status line, sits outside it and keeps the reader's.
				 *
				 * The list and not each link, for the reason the outline gives: every row is in
				 * the same language and the box is what has to mirror, so the selected row's bar
				 * lands on the side those words are read from. Measured at 1280px on hex-web's
				 * Arabic docs home: an English result heading was laid out right to left with
				 * 435px of empty space before its first character.
				 */}
				<ul
					id={IDS.searchResults}
					className="hx-search-results"
					role="listbox"
					{...contentMark(props.locale, props.searchLocale)}
				>
					{state.results.map((hit, position) => (
						<li
							key={`${hit.doc.slug}#${hit.doc.anchor}`}
							id={searchOptionId(position)}
							role="option"
							aria-selected={position === state.active}
							className="hx-search-result"
						>
							<Link
								ref={(element: HTMLAnchorElement | null) => {
									options.current[position] = element;
								}}
								to={docsHref({
									...props.address,
									slug: hit.doc.slug,
									anchor: hit.doc.anchor === PAGE_ROOT_ANCHOR ? undefined : hit.doc.anchor,
								})}
								className="hx-search-link"
								onClick={() => dismiss(hit.doc.slug)}
							>
								<span className="hx-search-title">{hit.doc.title}</span>
								{hit.doc.heading === '' ? null : (
									<span className="hx-search-heading">{hit.doc.heading}</span>
								)}
							</Link>
						</li>
					))}
				</ul>
			</dialog>
		</>
	);
}

/**
 * Whether the status line is shown, and not only given to a screen reader.
 *
 * For the two things the list cannot say. A count is beside the rows it counts, and an empty
 * list is a box with nothing in it, which looks the same whether the query matched nothing or
 * the search is broken. A broken one is said before anything is typed, because no query will
 * work until the page is loaded again.
 */
export function isStatusShown(state: SearchState): boolean {
	if (state.status === 'failed') return true;
	return state.status === 'ready' && state.query.trim() !== '' && state.results.length === 0;
}

/**
 * What the live region says.
 *
 * A count rather than a list, because the list is already in the DOM and reading it out
 * would announce every result twice. `shellPlural` is what makes the Arabic form right, which
 * is the case a `results.length === 1 ? a : b` in the component would get wrong in five
 * languages.
 */
export function statusText(state: SearchState, shell: ShellStrings): string {
	if (state.status === 'loading') return shellText(shell, 'searchLoading');
	// Before the results are looked at. With no index the list is empty and nothing was searched,
	// so "no results" would be an answer nobody worked out.
	if (state.status === 'failed') return shellText(shell, 'searchFailed');
	if (state.query.trim() === '') return '';
	if (state.results.length === 0)
		return shellText(shell, 'searchNoResults', { query: state.query });
	return shellPlural(shell, 'resultCount', state.results.length);
}
