/**
 * Markdown blocks to `Block[]`.
 *
 * A line-oriented recursive parser over the subset the AST can carry, and a refusal by
 * name for everything else. It is not a CommonMark implementation and does not try to
 * be: the union in `src/contracts/ast.ts` is sized to the real corpus, so a parser that
 * accepted more would be producing nodes with nowhere to go.
 *
 * What is deliberately absent, because each one otherwise reads as a bug:
 *
 * - **Setext headings.** `Title` followed by `===` or `---`. There is one heading
 *   spelling, `##`, and a page's `#` title lives in front matter. A thematic break is
 *   always a thematic break here, which is what the corpus's `---` between sections is.
 * - **Indented code blocks.** Four spaces of indent is list continuation in this
 *   parser, and a fence is the only way to write code. The corpus has no indented code
 *   block, and supporting both means every continuation line in a deep list is one
 *   stray space away from becoming a code block.
 * - **HTML blocks.** There is no `html` node. Raw HTML stays literal text and
 *   `no-raw-html` reports it, which is what makes "no `dangerouslySetInnerHTML`
 *   anywhere" a structural property rather than a promise.
 * - **Link reference definitions and footnotes.** Neither is in the corpus and
 *   footnotes are deferred to `ast-2` by name.
 *
 * Containers recurse by stripping their marker and re-entering with the same absolute
 * line numbers and adjusted columns, so a finding inside a step inside a list still
 * points at the line the author typed it on.
 */

import {
	type Block,
	type Blockquote,
	type Callout,
	type Code,
	type Figure,
	type FigureKind,
	type FigureOutline,
	type Heading,
	type HeadingDepth,
	type HeadingIdSource,
	type ImageNode,
	type Inline,
	type ListItem,
	type ListNode,
	type Paragraph,
	type Step,
	type Steps,
	type Table,
	type TableAlign,
	type TableCell,
	FIGURE_PLACEMENT,
	isPositionedFigureKind,
} from '../../../../src/contracts/ast.js';
import { directionOf, isLocale, type Direction } from '../../../../src/contracts/locales.js';
import { inlineText } from '../../../../src/ast/text.js';
import type { DocsProjectConfig } from '../../../../src/contracts/project.js';
import {
	CALLOUT_ALERT_PATTERN,
	CONTAINER_DIRECTIVE_NAMES,
	CONTAINER_DIRECTIVE_PATTERN,
	DIRECTIVE_CLOSE_PATTERN,
	EXPLICIT_HEADING_ID_PATTERN,
	LEAF_DIRECTIVE_PATTERN,
	SECTION_NUMBER_PATTERN,
	SNIPPET_ID_PATTERN,
	SNIPPET_INCLUDE_NAME,
	calloutKindOf,
	figureKindOf,
	isContainerDirective,
	misplacedFigureName,
	parseFenceInfo,
	parseHighlightLines,
	sectionNumberAnchor,
} from '../../../../src/contracts/source.js';

import {
	positionAt,
	raw,
	type ContainerRecord,
	type DirectiveRecord,
	type FoldedText,
	type NodeOrigins,
	type ParseServices,
	type ProseKind,
	type ProseSegment,
	type RawFinding,
	type ResolvedDestination,
	type SourcePoint,
} from '../types.js';
import { editDistance } from '../distance.js';
import { foldLines, type SourceLine } from './fold.js';
import { parseInline } from './inline.js';

export interface BlockContext {
	/** Relative to `docs/site/`. */
	file: string;
	config: DocsProjectConfig;
	origins: NodeOrigins;
	services: ParseServices;
	/** All appended to. One parse reports everything it found rather than the first thing. */
	problems: RawFinding[];
	prose: ProseSegment[];
	includes: string[];
	/**
	 * Every destination the inline parser resolved into the bundle, for the raw markdown.
	 * Required rather than optional, so a caller cannot build a context that quietly drops
	 * them and publishes a `<slug>.md` whose links point back into the source tree.
	 */
	destinations: ResolvedDestination[];
	/**
	 * Every directive this parse consumed, for the raw markdown. Required for the same
	 * reason: a context that dropped them would publish `:::` markers in `<slug>.md`.
	 */
	directives: DirectiveRecord[];
	/** Guards against a snippet that includes itself, directly or through another. */
	includeDepth: number;
	/**
	 * What the blocks being parsed sit inside, as a finding names it (`a warning callout`, `a
	 * step`, `a list item`, `a quotation`), or `undefined` at the top level of a page.
	 *
	 * A figure beside the text floats beside the paragraphs that follow it in the page's own
	 * column, so inside anything else it has no text to sit beside and is refused. The
	 * stylesheet only floats a figure that is a direct child of the prose column, so what this
	 * refuses would otherwise compile to a centred figure the author did not ask for, with
	 * nothing saying why. Required rather than optional, so a new recursion has to decide.
	 */
	within: string | undefined;
}

/** Where a line's text starts, which is what a directive record points at. */
function pointOf(line: SourceLine): SourcePoint {
	return { line: line.line, column: line.column };
}

/** The same, past the line's own indent: the first colon of a directive's close. */
function pointPastIndent(line: SourceLine): SourcePoint {
	return { line: line.line, column: line.column + indentOf(line.text) };
}

const FENCE = /^(`{3,}|~{3,})(.*)$/;
const ATX_HEADING = /^(#{1,6})[ \t]+(.*)$/;
const THEMATIC_BREAK = /^(?:-{3,}|\*{3,}|_{3,})$/;
const BULLET_MARKER = /^([-*+])([ \t]+)/;
const ORDERED_MARKER = /^(\d{1,9})([.)])([ \t]+)/;
const TASK_MARKER = /^\[([ xX])\][ \t]+/;
const TABLE_DELIMITER = /^\|?[ \t]*:?-{1,}:?[ \t]*(\|[ \t]*:?-{1,}:?[ \t]*)*\|?$/;

/** Leading spaces. Tabs are counted as one column, which is what the corpus writes. */
function indentOf(text: string): number {
	let count = 0;
	while (text[count] === ' ' || text[count] === '\t') count += 1;
	return count;
}

function isBlank(line: SourceLine | undefined): boolean {
	return line === undefined || line.text.trim() === '';
}

/** A line with `count` leading characters removed, keeping the absolute position. */
function shift(line: SourceLine, count: number): SourceLine {
	return { text: line.text.slice(count), line: line.line, column: line.column + count };
}

/**
 * Whether a line begins a block, and therefore ends the paragraph above it.
 *
 * An ordered list only interrupts a paragraph when it starts at 1, which is
 * CommonMark's rule and which exists for a real sentence: a paragraph whose wrapped
 * line begins "1985. The standard was" is prose, not a list.
 */
function startsBlock(lines: readonly SourceLine[], index: number): boolean {
	const line = lines[index] as SourceLine;
	const body = line.text.slice(indentOf(line.text));
	if (body === '') return true;
	if (ATX_HEADING.test(body)) return true;
	if (FENCE.test(body)) return true;
	if (THEMATIC_BREAK.test(body.trimEnd())) return true;
	if (body.startsWith('>')) return true;
	if (CONTAINER_DIRECTIVE_PATTERN.test(body.trimEnd())) return true;
	if (DIRECTIVE_CLOSE_PATTERN.test(body.trimEnd())) return true;
	if (LEAF_DIRECTIVE_PATTERN.test(body.trimEnd())) return true;
	const bullet = BULLET_MARKER.exec(body);
	if (bullet !== null && body.slice(bullet[0].length).trim() !== '') return true;
	const ordered = ORDERED_MARKER.exec(body);
	if (ordered !== null && ordered[1] === '1' && body.slice(ordered[0].length).trim() !== '') {
		return true;
	}
	// A table needs the line after it to be a delimiter row, which is why this takes the
	// whole array rather than one line. Without it a table written straight under a
	// paragraph with no blank line between them is swallowed into the paragraph, header
	// row and delimiter row and all, and what the reader sees is a line of pipes.
	if (body.includes('|') && isTableStart(lines, index)) return true;
	return false;
}

export function parseBlocks(lines: readonly SourceLine[], context: BlockContext): Block[] {
	const blocks: Block[] = [];

	const at = (line: number, column: number) =>
		({ kind: 'file', file: context.file, line, column }) as const;

	const problem = (
		rule: RawFinding['rule'],
		line: SourceLine,
		message: string,
		remediation: string | null = null,
	): void => {
		context.problems.push(
			raw(rule, at(line.line, line.column), null, message, {
				remediation,
				excerpt: line.text.trim() === '' ? null : line.text.trim(),
			}),
		);
	};

	/** Parses inline content and records its prose in one step, so neither is forgotten. */
	const inline = (
		folded: FoldedText,
		kind: ProseKind,
		node: Block | undefined,
		scope: 'inline' | 'cell' = 'inline',
	): Inline[] => {
		const result = parseInline(folded, {
			file: context.file,
			scope,
			kind,
			origins: context.origins,
			services: context.services,
			problems: context.problems,
		});
		if (result.prose.text.trim() !== '') {
			context.prose.push({
				file: context.file,
				kind,
				folded: result.prose,
				...(node === undefined ? {} : { node }),
			});
		}
		context.destinations.push(...result.destinations);
		context.directives.push(...result.directives);
		// One segment per title, carrying its own line and column. Kept out of the block's
		// prose on purpose: see `InlineResult.titles`.
		for (const title of result.titles) {
			if (title.text.trim() === '') continue;
			context.prose.push({ file: context.file, kind: 'title', folded: title });
		}
		return result.nodes;
	};

	const record = <T extends object>(node: T, line: SourceLine): T => {
		context.origins.set(node, { file: context.file, line: line.line, column: line.column });
		return node;
	};

	let index = 0;
	while (index < lines.length) {
		const line = lines[index] as SourceLine;
		if (isBlank(line)) {
			index += 1;
			continue;
		}

		const indent = indentOf(line.text);
		const body = line.text.slice(indent);
		const start = shift(line, indent);

		// ---- fenced code ---------------------------------------------------
		const fence = FENCE.exec(body);
		if (fence !== null) {
			const marker = fence[1] as string;
			const info = fence[2] as string;
			let end = index + 1;
			while (end < lines.length) {
				const candidate = (lines[end] as SourceLine).text.trim();
				if (
					candidate.startsWith(marker[0] as string) &&
					candidate.length >= marker.length &&
					candidate === candidate[0]?.repeat(candidate.length)
				) {
					break;
				}
				end += 1;
			}
			if (end >= lines.length) {
				problem(
					'unsupported-syntax',
					start,
					`A code fence opened with ${marker.length} ${marker[0] === '`' ? 'backticks' : 'tildes'} is never closed.`,
					'Close it with a marker at least as long as the one that opened it.',
				);
			}
			const content = lines
				.slice(index + 1, Math.min(end, lines.length))
				.map((source) => source.text.slice(Math.min(indent, indentOf(source.text))))
				.join('\n');
			blocks.push(record(codeBlock(info, content, start, context), start));
			index = Math.min(end + 1, lines.length);
			continue;
		}

		// ---- heading -------------------------------------------------------
		const heading = ATX_HEADING.exec(body);
		if (heading !== null) {
			const hashes = (heading[1] as string).length;
			const rest = heading[2] as string;
			if (hashes === 1) {
				problem(
					'no-h1-in-body',
					start,
					'A page cannot carry its own level one heading: the title is front matter and the shell renders it.',
					'Delete the line. The title in front matter is what the nav, the manifest, the search index and the tab all use.',
				);
				index += 1;
				continue;
			}
			blocks.push(
				headingBlock(hashes as HeadingDepth, rest, start, context, inline, record, problem),
			);
			index += 1;
			continue;
		}

		// ---- thematic break ------------------------------------------------
		if (THEMATIC_BREAK.test(body.trimEnd())) {
			blocks.push(record({ type: 'thematicBreak' }, start));
			index += 1;
			continue;
		}

		// ---- container directive -------------------------------------------
		const container = CONTAINER_DIRECTIVE_PATTERN.exec(body.trimEnd());
		if (container !== null) {
			const width = (container[1] as string).length;
			const name = container[2] as string;
			const label = container[3];
			const close = findClose(lines, index + 1, width);
			if (close === undefined) {
				problem(
					'unsupported-syntax',
					start,
					// The marker as the author typed it, not a literal three colons. A nested
					// container opens with four and the message quoting `:::note` sent a reader
					// looking for a line that is not in the file.
					`The "${':'.repeat(width)}${name}" container is never closed at the width it opened with (${width} colons).`,
					`Close it with a line of exactly ${width} colons. Nesting adds a colon to the outer marker.`,
				);
			}
			const inner = lines
				.slice(index + 1, close ?? lines.length)
				.map((source) => shift(source, Math.min(indent, indentOf(source.text))));
			const directive: ContainerRecord = {
				kind: 'container',
				name,
				label,
				open: pointOf(start),
				close: close === undefined ? undefined : pointPastIndent(lines[close] as SourceLine),
				inner: inner.map(pointOf),
				node: undefined,
			};
			context.directives.push(directive);
			const produced = directiveBlocks(name, label, inner, start, context, {
				inline,
				record,
				problem,
			});
			directive.node = produced.node;
			blocks.push(...produced.blocks);
			index = close === undefined ? lines.length : close + 1;
			continue;
		}

		// A close with nothing open. It would otherwise become a paragraph reading ":::",
		// which is a hole in the page with no sign of where it came from.
		if (DIRECTIVE_CLOSE_PATTERN.test(body.trimEnd())) {
			problem(
				'unsupported-syntax',
				start,
				'A directive close with no container open above it.',
				'Delete it, or open the container it was meant to close.',
			);
			context.directives.push({ kind: 'dropped', at: pointOf(start) });
			index += 1;
			continue;
		}

		// ---- leaf directive -------------------------------------------------
		const leaf = LEAF_DIRECTIVE_PATTERN.exec(body.trimEnd());
		if (leaf !== null) {
			const name = leaf[1] as string;
			const argument = leaf[2] as string;
			// Recorded before the outcome is known and settled below, so no arm can forget it.
			const directive: DirectiveRecord =
				name === SNIPPET_INCLUDE_NAME
					? { kind: 'include', at: pointOf(start), id: argument, expanded: false }
					: { kind: 'dropped', at: pointOf(start) };
			context.directives.push(directive);
			if (name !== SNIPPET_INCLUDE_NAME) {
				problem(
					'unsupported-syntax',
					start,
					`"::${name}" is not a leaf directive. The only one is "::${SNIPPET_INCLUDE_NAME}[id]".`,
					isContainerDirective(name)
						? `"${name}" is a container: open it with three colons and close it with three.`
						: null,
				);
			} else if (!SNIPPET_ID_PATTERN.test(argument)) {
				problem(
					'snippet-resolves',
					start,
					`"${argument}" is not a snippet id. Ids are one slug segment: lower case letters, digits and single hyphens.`,
				);
			} else if (context.includeDepth > 0) {
				problem(
					'snippet-resolves',
					start,
					'A snippet cannot include another snippet.',
					'Inline the fragment. Nesting transclusion makes the provenance of a page a graph nobody can read, and one cycle away from a build that does not terminate.',
				);
			} else {
				const resolved = context.services.resolveInclude(argument, {
					file: context.file,
					line: start.line,
					column: start.column,
				});
				if (resolved.ok) {
					context.includes.push(argument);
					blocks.push(...resolved.blocks);
					if (directive.kind === 'include') directive.expanded = true;
				} else {
					problem('snippet-resolves', start, resolved.message, resolved.remediation);
				}
			}
			index += 1;
			continue;
		}

		// ---- blockquote ------------------------------------------------------
		if (body.startsWith('>')) {
			let end = index;
			while (end < lines.length) {
				const candidate = lines[end] as SourceLine;
				if (isBlank(candidate)) break;
				if (!candidate.text.slice(indentOf(candidate.text)).startsWith('>')) break;
				end += 1;
			}
			const inner = lines.slice(index, end).map((source) => {
				const own = indentOf(source.text);
				const withoutMarker = source.text.slice(own + 1);
				const gap = withoutMarker.startsWith(' ') ? 1 : 0;
				return shift(source, own + 1 + gap);
			});
			blocks.push(quoteBlock(inner, start, context, { inline, record }));
			index = end;
			continue;
		}

		// ---- table -----------------------------------------------------------
		if (body.includes('|') && isTableStart(lines, index)) {
			const { table, next } = tableBlock(lines, index, context, { inline, record, problem });
			blocks.push(table);
			index = next;
			continue;
		}

		// ---- list -------------------------------------------------------------
		const bullet = BULLET_MARKER.exec(body);
		const ordered = ORDERED_MARKER.exec(body);
		if (
			(bullet !== null && body.slice(bullet[0].length).trim() !== '') ||
			(ordered !== null && body.slice(ordered[0].length).trim() !== '')
		) {
			const { list, next } = listBlock(lines, index, indent, context, { record });
			blocks.push(list);
			index = next;
			continue;
		}

		// ---- paragraph ----------------------------------------------------------
		let end = index + 1;
		while (end < lines.length && !startsBlock(lines, end)) end += 1;
		const paragraphLines = lines
			.slice(index, end)
			.map((source) => shift(source, indentOf(source.text)));
		for (const source of paragraphLines) {
			const malformed = malformedContainer(source.text) ?? malformedClose(source.text);
			if (malformed === undefined) continue;
			context.problems.push(
				raw('unsupported-syntax', at(source.line, source.column), null, malformed.message, {
					remediation: malformed.remediation,
					suggestion: malformed.suggestion,
					excerpt: source.text.trim(),
				}),
			);
		}
		const folded = foldLines(paragraphLines);
		const paragraph: Paragraph = { type: 'paragraph', children: [] };
		paragraph.children = inline(folded, 'paragraph', paragraph);
		record(paragraph, start);
		blocks.push(promoteFigure(paragraph, context));
		index = end;
	}

	return blocks;
}

/**
 * Every figure `promoteFigure` made, which is to say every figure that is not a container.
 *
 * A figure container refuses a figure inside it unless the figure is in here, so it can
 * tell a bare image from a nested container by the node alone. The records a container
 * leaves in `BlockContext.directives` cannot: a snippet is parsed by a `parseDocument` of
 * its own and hands back only its blocks, so a `:::diagram` arriving through `::include`
 * left no record on the including page and was drawn as the outer figure, at the
 * screenshot width, with its caption gone. A set of the figures that may be nested rather
 * than of those that may not, so a figure made any other way is refused, not let through.
 * Weak, and written once per node when it is made, so a node shared by two pages or two
 * builds reads the same in both.
 */
const PROMOTED_FIGURES = new WeakSet<Figure>();

/**
 * A paragraph holding nothing but an image becomes a figure.
 *
 * The promotion is a compile-time decision on purpose. Left to the renderer it would be
 * a heuristic re-run on every render, and the difference between `<p><img></p>` and
 * `<figure>` would depend on whether a stray space survived the parse.
 */
function promoteFigure(paragraph: Paragraph, context: BlockContext): Block {
	const meaningful = paragraph.children.filter(
		(child) => child.type !== 'text' || child.value.trim() !== '',
	);
	const only = meaningful[0];
	if (meaningful.length !== 1 || only === undefined || only.type !== 'image') return paragraph;
	const figure: Figure = { type: 'figure', image: only };
	PROMOTED_FIGURES.add(figure);
	const origin = context.origins.get(paragraph);
	if (origin !== undefined) context.origins.set(figure, origin);
	return figure;
}

/**
 * The sentence every refusal of a container name ends with: the names there are.
 *
 * Built from `CONTAINER_DIRECTIVE_NAMES` rather than written out, so a figure kind or a
 * container added to the union is in the list an author is shown the day it is accepted.
 */
const CONTAINER_NAMES_SENTENCE = `The container directives are ${CONTAINER_DIRECTIVE_NAMES.slice(0, -1).join(', ')} and ${CONTAINER_DIRECTIVE_NAMES[CONTAINER_DIRECTIVE_NAMES.length - 1]}.`;

/**
 * The container name a misspelt one most plausibly meant, or `undefined`.
 *
 * Two edits at most, and nothing for a name under four letters, where two edits reach
 * half the list: `:::tipz` is offered `tip` and `:::aside` is offered nothing, because a
 * suggestion that is merely the nearest word sends the author to the wrong directive.
 */
function nearestContainerName(name: string): string | undefined {
	if (name.length < 4) return undefined;
	let best: string | undefined;
	let distance = 3;
	for (const candidate of CONTAINER_DIRECTIVE_NAMES) {
		const measured = editDistance(name, candidate);
		if (measured < distance) {
			best = candidate;
			distance = measured;
		}
	}
	return best;
}

/**
 * A line that starts the way a container opening starts: colons, perhaps a space, a name
 * in either case, and whatever follows it.
 *
 * Two colons or more, not three, because `::diagram` is a slip nothing else reads: with no
 * label it is not a leaf directive either, so it was a paragraph, and with a `::` under it
 * nothing at all was said. Full-width colons too, because `：：：diagram`
 * is what a Chinese or Japanese input method types for `:::diagram`, and a translation
 * can carry it in the same way.
 */
const CONTAINER_LIKE = /^([:：]{2,})([ \t]*)([A-Za-z][A-Za-z0-9-]*)(.*)$/;

/**
 * Whether a container never holds another, so that three colons are its width wherever it
 * sits. A figure holds one image and a table one table. A callout or a step may hold a
 * container, and a steps always holds step containers, so each of those opens with a
 * colon more than whatever it holds, and a line typed with too few colons gives no one
 * right width for it.
 */
function holdsNoContainer(name: string): boolean {
	return name === 'figure' || name === 'table' || figureKindOf(name) !== undefined;
}

export interface MalformedContainer {
	message: string;
	remediation: string;
	/** The line as it should have been typed, or `null` where there is no one right answer. */
	suggestion: string | null;
}

/**
 * What can be wrong after the name, each with the reason a finding states and whether the
 * corrected line is certain. It is not certain where the fix would drop words the author
 * wrote: text after the label, a label cut short by a `]` inside it, or anything between
 * the name and the label. Attributes are dropped without asking, because nothing reads
 * them.
 */
const SHAPE_PROBLEMS = {
	attributes: {
		reason: 'attributes after a directive are not part of this grammar',
		certain: true,
	},
	unclosed: { reason: 'its label is never closed with "]"', certain: true },
	bracket: {
		reason: 'a label ends at its first "]", so it cannot hold a link or a bracket',
		certain: false,
	},
	trailing: { reason: 'nothing may follow the label', certain: false },
	spaced: { reason: 'there is a space between the name and its label', certain: true },
	bare: { reason: 'a label has to be in brackets', certain: true },
	attached: { reason: 'only a bracketed label may follow the name', certain: false },
} as const;

type ShapeProblem = keyof typeof SHAPE_PROBLEMS;

/**
 * What is wrong with a line that opens like a container and is not one.
 *
 * `CONTAINER_DIRECTIVE_PATTERN` refuses such a line without a word: it is a paragraph, and
 * the only finding it produced was the orphaned close below it, which names the wrong line
 * and says nothing about the fix. For `:::diagram` that is worse than a hole. The misspelt
 * forms an author actually types (`:::Diagram[...]`, `:::diagram [...]`,
 * `:::figure[...]{.wide}`) leave the image on the page, drawn inline at its own size, with
 * the marker printed beside it, which reads as nearly right. `::diagram` with a blank line
 * on either side of the image was worse: the image became an ordinary figure at the
 * screenshot width, and with `::` as its close no finding was produced at all.
 *
 * Read only for a line that starts with two colons or more, ASCII or full-width, and an
 * ASCII letter, and whose name, lower-cased or one or two edits away, is a container this
 * grammar has, so prose is never a finding and a line nothing here could have meant is
 * left to the close's own. A two-colon line that the leaf pattern matches is the leaf
 * branch's to refuse, and is not read here. It reports the first thing wrong, and suggests
 * the corrected line when there is exactly one. The parse is not changed: the line stays a
 * paragraph, as it always was, so no page that compiled before compiles to anything
 * different now.
 */
export function malformedContainer(text: string): MalformedContainer | undefined {
	const line = text.trim();
	if (CONTAINER_DIRECTIVE_PATTERN.test(line) || LEAF_DIRECTIVE_PATTERN.test(line)) {
		return undefined;
	}
	const match = CONTAINER_LIKE.exec(line);
	if (match === null) return undefined;
	const colons = match[1] as string;
	const gap = match[2] as string;
	const typed = match[3] as string;
	const rest = match[4] as string;
	const lower = typed.toLowerCase();
	const name = isContainerDirective(lower) ? lower : nearestContainerName(lower);
	if (name === undefined) return undefined;

	const wideColons = colons.includes('：');
	const short = colons.length < 3;
	const shape = labelShape(rest);
	const problem = shape.problem === undefined ? undefined : SHAPE_PROBLEMS[shape.problem];
	const nameReason =
		typed !== lower
			? 'directive names are lower case'
			: lower !== name
				? `"${typed}" is not a container directive`
				: undefined;
	const colonReason = wideColons
		? 'a directive is written with the ASCII colon ":", not the full-width "："'
		: short
			? 'a container opens with three colons, not two'
			: undefined;
	// A wrong colon and a wrong name are named together, because the corrected line that
	// would fix both is not always offered: `::Steps` has no one right width.
	const reason =
		colonReason !== undefined
			? nameReason === undefined
				? colonReason
				: `${colonReason}, and ${nameReason}`
			: gap !== ''
				? 'there is a space between the colons and the name'
				: (nameReason ?? problem?.reason);
	if (reason === undefined) return undefined;

	// The width the author typed, in ASCII. Where they typed two, the width is this line's
	// to choose, and three is the right one only for a container that never holds another.
	const opening = ':'.repeat(Math.max(3, colons.length));
	const widthKnown = !short || holdsNoContainer(name);
	const corrected = `${opening}${name}${shape.label === undefined ? '' : `[${shape.label}]`}`;
	const shapeCertain = (problem?.certain ?? true) && CONTAINER_DIRECTIVE_PATTERN.test(corrected);
	const certain = shapeCertain && widthKnown;
	const fix = certain
		? `Write "${corrected}".`
		: shapeCertain
			? `Write "${corrected}", or more colons if it holds a container: nesting adds a colon to the outer marker.`
			: shape.problem === 'bracket'
				? 'Write the label without it. A label cannot hold a "]", escaped or not, so a link belongs in the text beside the container.'
				: 'Write three or more colons, a lower-case name and an optional label in brackets, with nothing after the label.';
	const wide =
		shape.problem === 'attributes' && name === 'figure'
			? ` To draw a figure at the reading measure rather than the screenshot width, open it as "${opening}diagram[...]"; to put it beside the text, open it as "${opening}figure-start[...]" or "${opening}figure-end[...]".`
			: '';
	return {
		message: `This line opens no container: ${reason}.`,
		remediation: `${fix}${wide} Until then the line is a paragraph, and a close below it is reported as closing nothing.`,
		suggestion: certain ? corrected : null,
	};
}

/** A line of nothing but colons, at least two of them, ASCII or full-width. */
const CLOSE_LIKE = /^[:：]{2,}$/;

/**
 * What is wrong with a line that closes like a container and is not a close.
 *
 * `DIRECTIVE_CLOSE_PATTERN` reads three ASCII colons or more and nothing else, so the `::`
 * an author types under a `::diagram`, and the `：：：` an input method types for `:::`, are
 * paragraphs that print the colons. Each is reported here on its own line, which is the
 * line to fix, whether the opening above it was misspelt too or was right and is now
 * reported as never closed.
 *
 * A close's width is its opening's, so the corrected line is certain only where the author
 * typed a width, three full-width colons or more. Two leave it to the opening.
 */
export function malformedClose(text: string): MalformedContainer | undefined {
	const line = text.trim();
	if (DIRECTIVE_CLOSE_PATTERN.test(line) || !CLOSE_LIKE.test(line)) return undefined;
	const wideColons = line.includes('：');
	const corrected = line.length < 3 ? null : ':'.repeat(line.length);
	return {
		message: wideColons
			? 'This line closes no container: a directive is written with the ASCII colon ":", not the full-width "：".'
			: 'This line closes no container: a close is three colons or more, and this one has two.',
		remediation: `${corrected === null ? 'Close the container with as many colons as opened it, three or more.' : `Write "${corrected}".`} Until then the line is a paragraph that prints the colons.`,
		suggestion: corrected,
	};
}

/** What follows a container's name, read the way an author meant it. */
function labelShape(rest: string): {
	label: string | undefined;
	problem: ShapeProblem | undefined;
} {
	if (rest === '') return { label: undefined, problem: undefined };
	if (rest.startsWith('{')) return { label: undefined, problem: 'attributes' };
	if (rest.startsWith('[')) {
		const close = rest.indexOf(']');
		if (close === -1) return { label: rest.slice(1), problem: 'unclosed' };
		const label = rest.slice(1, close);
		const after = rest.slice(close + 1).trim();
		if (after === '') return { label, problem: undefined };
		if (after.startsWith('{')) return { label, problem: 'attributes' };
		return { label, problem: label.includes('[') ? 'bracket' : 'trailing' };
	}
	if (/^[ \t]/.test(rest)) {
		const trimmed = rest.trim();
		if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) {
			return { label: trimmed, problem: 'bare' };
		}
		const inner = labelShape(trimmed);
		return { label: inner.label, problem: inner.problem ?? 'spaced' };
	}
	return { label: undefined, problem: 'attached' };
}

/** The line index of the directive close at exactly `width` colons, or `undefined`. */
function findClose(lines: readonly SourceLine[], from: number, width: number): number | undefined {
	for (let index = from; index < lines.length; index += 1) {
		const candidate = (lines[index] as SourceLine).text.trim();
		const close = DIRECTIVE_CLOSE_PATTERN.exec(candidate);
		if (close !== null && (close[1] as string).length === width) return index;
	}
	return undefined;
}

function codeBlock(info: string, content: string, start: SourceLine, context: BlockContext): Code {
	const parsed = parseFenceInfo(info);
	const allowed = context.config.code.languages;

	for (const message of parsed.problems) {
		context.problems.push(
			raw(
				'unsupported-syntax',
				{ kind: 'file', file: context.file, line: start.line, column: start.column },
				null,
				message,
				{ excerpt: info.trim() === '' ? null : info.trim() },
			),
		);
	}

	if (parsed.lang === undefined) {
		context.problems.push(
			raw(
				'code-fence-language',
				{ kind: 'file', file: context.file, line: start.line, column: start.column },
				null,
				'This fence carries no language, so it renders unhighlighted and nothing says whether that was intended.',
				{
					remediation: `Label it. Use "${allowed.includes('text') ? 'text' : allowed[0]}" for output, a tree or anything that is deliberately not code.`,
				},
			),
		);
	} else if (!allowed.includes(parsed.lang)) {
		context.problems.push(
			raw(
				'code-fence-language',
				{ kind: 'file', file: context.file, line: start.line, column: start.column },
				null,
				`"${parsed.lang}" is not in this project's fence language allowlist.`,
				{
					remediation: `Add it to code.languages in docs.json, or fix the spelling. The allowlist is ${allowed.join(', ')}.`,
					excerpt: parsed.lang,
				},
			),
		);
	}

	const highlighted = context.services.highlight(content, parsed.lang);
	const options = parsed.options;

	const code: Code = {
		...(parsed.lang === undefined ? {} : { lang: parsed.lang }),
		...(highlighted.label === undefined ? {} : { langLabel: highlighted.label }),
		type: 'code',
		highlighted: highlighted.highlighted,
		lines: highlighted.lines,
		showLineNumbers: options.lineNumbers === true,
	};

	if (typeof options.title === 'string') {
		code.filename = options.title;
		// The third piece of reader-visible text the house rules could not see. A fence's
		// `title=` is rendered as the code block's filename caption, so an em dash or a
		// banned phrase in one shipped and no rule scanned it. Located by searching the
		// fence line rather than by threading offsets out of `parseFenceInfo`, which would
		// mean a contract change for a column: the value appears once on that line, and
		// falling back to the start of the line names the fence, which is where an author
		// would look anyway.
		const at = start.text.indexOf(options.title);
		context.prose.push({
			file: context.file,
			kind: 'title',
			folded: {
				text: options.title,
				runs: [
					{
						offset: 0,
						length: options.title.length,
						line: start.line,
						column: start.column + (at === -1 ? 0 : at),
					},
				],
			},
		});
	}
	if (typeof options.start === 'string') {
		const startLine = Number(options.start);
		if (!Number.isInteger(startLine) || startLine < 1) {
			context.problems.push(
				raw(
					'unsupported-syntax',
					{ kind: 'file', file: context.file, line: start.line, column: start.column },
					null,
					`start="${options.start}" is not a line number.`,
					{ remediation: 'Write a positive whole number, as start=12.' },
				),
			);
		} else {
			code.startLine = startLine;
		}
	}
	if (typeof options.highlight === 'string') {
		const marked = parseHighlightLines(options.highlight);
		if (marked === undefined) {
			context.problems.push(
				raw(
					'unsupported-syntax',
					{ kind: 'file', file: context.file, line: start.line, column: start.column },
					null,
					`highlight="${options.highlight}" is not a line list.`,
					{
						remediation:
							'Write comma-separated numbers and inclusive ranges, as highlight="2,5-7".',
					},
				),
			);
		} else {
			code.highlight = marked;
		}
	}
	if (options.wrap === true) code.wrap = true;

	return code;
}

type InlineFn = (
	folded: FoldedText,
	kind: ProseKind,
	node: Block | undefined,
	scope?: 'inline' | 'cell',
) => Inline[];
type RecordFn = <T extends object>(node: T, line: SourceLine) => T;
type ProblemFn = (
	rule: RawFinding['rule'],
	line: SourceLine,
	message: string,
	remediation?: string | null,
) => void;

function headingBlock(
	depth: HeadingDepth,
	rest: string,
	start: SourceLine,
	context: BlockContext,
	inline: InlineFn,
	record: RecordFn,
	problem: ProblemFn,
): Heading {
	if (depth > 4) {
		problem(
			'heading-depth',
			start,
			`A level ${depth} heading is deeper than anything this package renders distinguishably.`,
			'Restructure the section, or split the page. Four levels is already a page asking to be two.',
		);
	}

	let text = rest.trimEnd();
	let explicit: string | undefined;
	const marked = EXPLICIT_HEADING_ID_PATTERN.exec(text);
	if (marked !== null) {
		explicit = marked[1] as string;
		text = text.slice(0, marked.index).trimEnd();
		context.directives.push({ kind: 'headingId', line: start.line });
	}

	const offset = start.text.length - rest.length;
	const folded = foldLines([{ text, line: start.line, column: start.column + offset }]);

	const heading: Heading = { type: 'heading', depth, id: '', idSource: 'slug', children: [] };
	heading.children = inline(folded, 'heading', heading);

	const flattened = inlineText(heading.children);
	const derived = deriveHeadingId(flattened, explicit, context.config.headingIds);
	heading.id = derived.id;
	heading.idSource = derived.source;
	record(heading, start);
	return heading;
}

export interface DerivedHeadingId {
	id: string;
	source: HeadingIdSource;
}

/**
 * The anchor a heading answers to, before the page makes it unique.
 *
 * An explicit `{#id}` always wins, because it is the only spelling that is identical in
 * every language and a translator is asked to copy it across unchanged. Section numbers
 * win next under a project configured for them: `#section-4` addresses the same clause
 * in all seven languages, and slugified headings would give every language its own
 * anchors and break every inbound link with nothing reporting it.
 */
export function deriveHeadingId(
	text: string,
	explicit: string | undefined,
	mode: DocsProjectConfig['headingIds'],
): DerivedHeadingId {
	if (explicit !== undefined) return { id: explicit, source: 'explicit' };
	if (mode === 'section-number') {
		const numbered = SECTION_NUMBER_PATTERN.exec(text);
		if (numbered !== null) {
			return { id: sectionNumberAnchor(numbered[1] as string), source: 'section-number' };
		}
	}
	return { id: slugifyHeading(text), source: 'slug' };
}

/**
 * Heading text to an anchor.
 *
 * Letters and numbers in any script survive, which is what makes an anchor
 * locale-dependent by construction and is why `aliases` exists. A heading with no
 * letters at all, which is a heading made entirely of punctuation, falls back to
 * `section`; the page's uniqueness pass then numbers it.
 */
export function slugifyHeading(text: string): string {
	const slug = text
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '');
	return slug === '' ? 'section' : slug;
}

function quoteBlock(
	inner: readonly SourceLine[],
	start: SourceLine,
	context: BlockContext,
	helpers: { inline: InlineFn; record: RecordFn },
): Blockquote | Callout {
	const first = inner[0];
	const alert = first === undefined ? null : CALLOUT_ALERT_PATTERN.exec(first.text.trim());
	if (alert !== null && first !== undefined) {
		const kind = calloutKindOf(alert[1] as string);
		if (kind !== undefined) {
			const callout: Callout = { type: 'callout', kind, children: [] };
			context.directives.push({ kind: 'alert', at: pointPastIndent(first), node: callout });
			callout.children = parseBlocks(inner.slice(1), { ...context, within: `a ${kind} callout` });
			return helpers.record(callout, start);
		}
	}
	const quote: Blockquote = { type: 'blockquote', children: [] };
	quote.children = parseBlocks(inner, { ...context, within: 'a quotation' });
	return helpers.record(quote, start);
}

function directiveBlocks(
	name: string,
	label: string | undefined,
	inner: readonly SourceLine[],
	start: SourceLine,
	context: BlockContext,
	helpers: { inline: InlineFn; record: RecordFn; problem: ProblemFn },
): { blocks: Block[]; node: ContainerRecord['node'] } {
	const { inline, record, problem } = helpers;
	// What a refused container leaves: its contents as ordinary blocks, and no node.
	const kept = (blocks: Block[]) => ({ blocks, node: undefined });

	const labelFolded = (kind: ProseKind): Inline[] => {
		if (label === undefined || label === '') return [];
		const column = start.column + start.text.indexOf('[') + 1;
		return inline(foldLines([{ text: label, line: start.line, column }]), kind, undefined);
	};

	if (!isContainerDirective(name)) {
		// The message names what was typed and nothing else, so it reads the same whether or
		// not a suggestion follows; the near miss goes in the remediation and, as the whole
		// corrected line, in `suggestion`, which is where an agent looks for a fix to apply.
		// A name for placing a figure is read before the near misses, because `figure-right`
		// means `figure-end` or `figure-start` by the page's direction and no edit distance
		// knows which.
		const colons = /^:+/.exec(start.text)?.[0] ?? ':::';
		const misplaced = misplacedFigureName(name, directionOfFile(context.file), {
			colons,
			label,
		});
		const near = misplaced === undefined ? nearestContainerName(name) : undefined;
		const lead =
			misplaced !== undefined
				? `${misplaced.reason} `
				: near === undefined
					? ''
					: `Did you mean "${colons}${near}"? `;
		context.problems.push(
			raw(
				'unsupported-syntax',
				{ kind: 'file', file: context.file, line: start.line, column: start.column },
				null,
				`":::${name}" is not a directive this AST major understands.`,
				{
					remediation: `${lead}${CONTAINER_NAMES_SENTENCE} The contents are kept as ordinary blocks.`,
					suggestion:
						misplaced !== undefined
							? misplaced.suggestion
							: near === undefined
								? null
								: `${colons}${near}${label === undefined ? '' : `[${label}]`}`,
					excerpt: start.text.trim() === '' ? null : start.text.trim(),
				},
			),
		);
		return kept(parseBlocks(inner, context));
	}

	const kind = calloutKindOf(name);
	if (kind !== undefined) {
		const callout: Callout = { type: 'callout', kind, children: [] };
		const title = labelFolded('caption');
		if (title.length > 0) callout.title = title;
		callout.children = parseBlocks(inner, { ...context, within: `a ${kind} callout` });
		return { blocks: [record(callout, start)], node: callout };
	}

	if (name === 'steps') {
		const steps: Steps = { type: 'steps', children: [] };
		steps.children = parseSteps(inner, context, helpers);
		if (steps.children.length === 0) {
			problem(
				'unsupported-syntax',
				start,
				'A steps container holds step containers and nothing else, and this one holds none.',
				'Wrap each step in ":::step[Title]". A steps container is what HowTo structured data is derived from, so an empty one is a claim with nothing behind it.',
			);
		}
		return { blocks: [record(steps, start)], node: steps };
	}

	if (name === 'step') {
		problem(
			'unsupported-syntax',
			start,
			'A step container only means anything inside a steps container.',
			'Wrap the steps in "::::steps", with one more colon than the steps themselves.',
		);
		return kept(parseBlocks(inner, context));
	}

	// `figure`, and every figure kind: `:::diagram` is a figure drawn at the reading measure,
	// and holds what a figure holds. The messages name the container as typed, so a refused
	// diagram is not reported as a figure the author never wrote.
	const figureKind = figureKindOf(name);
	if (name === 'figure' || figureKind !== undefined) {
		const children = parseBlocks(inner, context);
		const image = firstImage(children);
		if (image === undefined) {
			problem(
				'unsupported-syntax',
				start,
				`A ${name} container holds exactly one image.`,
				'Put the image inside it, or use an ordinary paragraph.',
			);
			return kept(children);
		}
		// A figure container inside another. Both compile to a figure, and the outer one
		// takes the inner one's image, so the inner caption and the inner kind vanished with
		// no finding: a `:::diagram` wrapped in a `:::figure` was drawn at the screenshot
		// width, which is exactly the silent fallback the marker exists to rule out. Any
		// figure child that is not a promoted bare image is a container, written here or
		// brought in by a snippet (see `PROMOTED_FIGURES`). Its name is its kind, or
		// `figure` for none, because a figure kind is the container name that makes it.
		const nested = children.find(
			(child): child is Figure => child.type === 'figure' && !PROMOTED_FIGURES.has(child),
		);
		if (nested !== undefined) {
			const from = context.origins.get(nested)?.file;
			const snippet = from !== undefined && from !== context.file ? from : undefined;
			problem(
				'unsupported-syntax',
				start,
				`A ${name} container holds an image, and this one holds a ${nested.kind ?? 'figure'} container${snippet === undefined ? '' : `, from ${snippet}`}.`,
				`Keep one container and remove the other${snippet === undefined ? '' : ', here or in the snippet'}. Until then the page draws the outer ${name} and drops the inner one's caption and width.`,
			);
		}
		// Two ways to hold more than an image, and only the first used to be reported. A
		// paragraph holding nothing but an image is already a `figure` by the time
		// `parseBlocks` returns, so a single child that is still a `paragraph` is one that
		// had words around the image. `:::figure[Caption]` wrapping `Before the image
		// ![alt](scan.png) after the image.` compiled to a figure and a caption with the
		// sentence gone, no finding, and a prose segment still recorded for text that would
		// not ship, so the linter could report a style problem at a line the reader never
		// sees. This guard's own message already promised to report exactly that.
		const surrounded = children.some(
			(child) =>
				child.type === 'paragraph' &&
				child.children.some((inlineChild) => inlineChild.type === 'image'),
		);
		if (children.length > 1 || surrounded) {
			problem(
				'unsupported-syntax',
				start,
				surrounded && children.length === 1
					? `A ${name} container holds one image, and this one holds an image with text around it.`
					: `A ${name} container holds one image and its caption, and this one holds more.`,
				'Move the extra text outside it. Anything else in the container is dropped, because a figure carries an image and a caption and has nowhere to put a paragraph.',
			);
		}
		const placed = placeFigure(name, figureKind, image, label, start, context, problem);
		const figure: Figure =
			placed.kind === undefined
				? { type: 'figure', image }
				: { type: 'figure', kind: placed.kind, image };
		// A caption a cutout refused is never folded, so its words are not linted as prose a
		// reader will see: they do not ship.
		if (placed.caption) {
			const caption = labelFolded('caption');
			if (caption.length > 0) figure.caption = caption;
		}
		if (placed.outline !== undefined) figure.outline = placed.outline;
		return { blocks: [record(figure, start)], node: figure };
	}

	// `table`: the caption is the directive's label rather than the container's last
	// paragraph, because the paragraph form is ambiguous with the prose that follows a
	// table and the ambiguity only shows up as a missing sentence on a published page.
	const children = parseBlocks(inner, context);
	const table = children.find((child): child is Table => child.type === 'table');
	if (table === undefined) {
		problem(
			'unsupported-syntax',
			start,
			'A table container holds exactly one table.',
			'Put the table inside it. The container exists to carry the caption.',
		);
		return kept(children);
	}
	const caption = labelFolded('caption');
	if (caption.length > 0) table.caption = caption;
	return { blocks: children, node: table };
}

/**
 * The kind a figure container compiles to, whether it keeps its caption, and a cutout's
 * outline, with a finding for each thing that stops a figure sitting where its name says.
 *
 * A figure beside the text sits beside the paragraphs after it in the page's own column,
 * so it is refused inside anything else and in a snippet, which cannot know what will
 * follow it on the page that includes it. Either is drawn as an ordinary figure, caption
 * kept, which reads correctly anywhere. A cutout has no caption, because text follows its
 * outline and a caption under it would sit inside the shape the text wraps. Its outline is
 * read from the image here, and one that cannot be read compiles as a `figure-end`, which
 * wraps the image's rectangle instead.
 *
 * In that order, so each finding names the first thing to fix: a cutout in a callout is
 * told to move, not that its caption is extra.
 */
function placeFigure(
	name: string,
	kind: FigureKind | undefined,
	image: ImageNode,
	label: string | undefined,
	start: SourceLine,
	context: BlockContext,
	problem: ProblemFn,
): { kind: FigureKind | undefined; caption: boolean; outline?: FigureOutline } {
	if (!isPositionedFigureKind(kind)) return { kind, caption: true };
	if (context.within !== undefined) {
		problem(
			'unsupported-syntax',
			start,
			`A ${name} inside ${context.within} cannot sit beside the page's text.`,
			'Move it out to the page, directly above the paragraph it belongs beside, or open it as ":::figure[...]" here. Until then it is drawn as an ordinary figure.',
		);
		return { kind: undefined, caption: true };
	}
	if (context.includeDepth > 0) {
		problem(
			'unsupported-syntax',
			start,
			`A ${name} in a snippet cannot know which text it will sit beside.`,
			'Put the figure in each page that includes the snippet, directly above the paragraph it belongs beside, or open it as ":::figure[...]" in the snippet. Until then it is drawn as an ordinary figure.',
		);
		return { kind: undefined, caption: true };
	}
	if (FIGURE_PLACEMENT[kind].wrap === 'box') return { kind, caption: true };
	if (label !== undefined && label !== '') {
		problem(
			'unsupported-syntax',
			start,
			`A cutout has no caption, and this ${name} has one.`,
			'Move the words into the paragraph beside it, or open it as ":::figure-end[...]", which draws a caption under the image. Text follows a cutout\'s outline, and a caption under it would sit inside the shape the text wraps. Until then the cutout is drawn without the caption.',
		);
	}
	const traced = context.services.traceOutline(image.src);
	if (traced.ok) return { kind, caption: false, outline: traced.outline };
	problem(
		'figure-cutout-image',
		start,
		`The image of this ${name}, ${traced.asset}, ${traced.reason}.`,
		'Export it as a PNG with a transparent background, not interlaced, cropped close to the object and 512 to 768 pixels wide. Check what a file declares before committing it: ffprobe -v error -select_streams v:0 -show_entries stream=pix_fmt -of default=nw=1:nk=1 <file> prints rgba, rgba64be, ya8, ya16be or pal8 for a PNG that can carry transparency, and rgba alone does not prove a transparent pixel. To wrap the image\'s rectangle instead, open it as ":::figure-end[...]". Until then it is compiled as a figure-end.',
	);
	return { kind: 'figure-end', caption: false };
}

/**
 * The direction of the page a file is, from its locale directory, or left to right for a
 * file in none. Snippets mirror `content/`, so either tree gives the locale.
 */
function directionOfFile(file: string): Direction {
	const locale = /^(?:content|snippets)\/([^/]+)\//.exec(file)?.[1];
	return locale !== undefined && isLocale(locale) ? directionOf(locale) : 'ltr';
}

function firstImage(blocks: readonly Block[]): ImageNode | undefined {
	for (const block of blocks) {
		if (block.type === 'figure') return block.image;
		if (block.type !== 'paragraph') continue;
		for (const child of block.children) if (child.type === 'image') return child;
	}
	return undefined;
}

function parseSteps(
	inner: readonly SourceLine[],
	context: BlockContext,
	helpers: { inline: InlineFn; record: RecordFn; problem: ProblemFn },
): Step[] {
	const steps: Step[] = [];
	let index = 0;
	while (index < inner.length) {
		const line = inner[index] as SourceLine;
		if (isBlank(line)) {
			index += 1;
			continue;
		}
		const indent = indentOf(line.text);
		const start = shift(line, indent);
		const container = CONTAINER_DIRECTIVE_PATTERN.exec(start.text.trimEnd());
		if (container === null || container[2] !== 'step') {
			helpers.problem(
				'unsupported-syntax',
				start,
				'A steps container holds step containers and nothing else.',
				'Move this into a ":::step[Title]" or out of the steps container.',
			);
			context.directives.push({ kind: 'dropped', at: pointOf(start) });
			index += 1;
			continue;
		}
		const width = (container[1] as string).length;
		const close = findClose(inner, index + 1, width);
		if (close === undefined) {
			helpers.problem(
				'unsupported-syntax',
				start,
				`This step is never closed at the width it opened with (${width} colons).`,
			);
		}
		const label = container[3] ?? '';
		const body = inner
			.slice(index + 1, close ?? inner.length)
			.map((source) => shift(source, Math.min(indent, indentOf(source.text))));

		const step: Step = { type: 'step', id: '', title: [], children: [] };
		context.directives.push({
			kind: 'container',
			name: 'step',
			label: container[3],
			open: pointOf(start),
			close: close === undefined ? undefined : pointPastIndent(inner[close] as SourceLine),
			inner: body.map(pointOf),
			node: step,
		});
		const column = start.column + start.text.indexOf('[') + 1;
		step.title =
			label === ''
				? []
				: helpers.inline(
						foldLines([{ text: label, line: start.line, column }]),
						'stepTitle',
						undefined,
					);
		step.id = slugifyHeading(inlineText(step.title));
		step.children = parseBlocks(body, { ...context, within: 'a step' });
		steps.push(helpers.record(step, start));
		index = close === undefined ? inner.length : close + 1;
	}
	return steps;
}

function isTableStart(lines: readonly SourceLine[], index: number): boolean {
	const header = lines[index];
	const delimiter = lines[index + 1];
	if (header === undefined || delimiter === undefined) return false;
	if (!header.text.includes('|')) return false;
	const body = delimiter.text.trim();
	return body.includes('-') && body.includes('|') && TABLE_DELIMITER.test(body);
}

/** Splits a table row on unescaped pipes, keeping each cell's column in the source line. */
function splitRow(line: SourceLine): SourceLine[] {
	const cells: SourceLine[] = [];
	let current = '';
	let from = 0;
	const text = line.text.trim();
	const lead = line.text.length - line.text.trimStart().length;
	const flush = (end: number): void => {
		const trimmed = current.trim();
		const offset = trimmed === '' ? 0 : current.indexOf(trimmed);
		cells.push({ text: trimmed, line: line.line, column: line.column + lead + from + offset });
		current = '';
		from = end + 1;
	};
	for (let index = 0; index < text.length; index += 1) {
		const character = text[index] as string;
		if (character === '\\') {
			current += text.slice(index, index + 2);
			index += 1;
			continue;
		}
		if (character === '|') {
			flush(index);
			continue;
		}
		current += character;
	}
	flush(text.length);
	// The outer pipes produce an empty cell at each end. Dropping them here rather than
	// in the caller is what keeps a row with no outer pipes parsing the same way.
	if (cells.length > 0 && (cells[0] as SourceLine).text === '' && text.startsWith('|')) {
		cells.shift();
	}
	if (cells.length > 0 && (cells.at(-1) as SourceLine).text === '' && text.endsWith('|')) {
		cells.pop();
	}
	return cells;
}

function alignmentOf(cell: string): TableAlign | null {
	const left = cell.startsWith(':');
	const right = cell.endsWith(':');
	if (left && right) return 'center';
	if (left) return 'left';
	if (right) return 'right';
	return null;
}

function tableBlock(
	lines: readonly SourceLine[],
	index: number,
	context: BlockContext,
	helpers: { inline: InlineFn; record: RecordFn; problem: ProblemFn },
): { table: Table; next: number } {
	const headerLine = lines[index] as SourceLine;
	const delimiterLine = lines[index + 1] as SourceLine;
	const headerCells = splitRow(headerLine);
	const declared = splitRow(delimiterLine).map((cell) => alignmentOf(cell.text));
	// `align` is one entry per column, so a delimiter row with a different number of
	// cells is padded rather than carried across. A short row would otherwise index past
	// the end and give the last columns `undefined` where the contract says `null`.
	const alignment: (TableAlign | null)[] = headerCells.map((_, column) => declared[column] ?? null);

	const cellNode = (source: SourceLine): TableCell => {
		const cell: TableCell = { type: 'tableCell', children: [] };
		cell.children = helpers.inline(foldLines([source]), 'tableCell', undefined, 'cell');
		context.origins.set(cell, {
			file: context.file,
			line: source.line,
			column: source.column,
		});
		return cell;
	};

	const header = headerCells.map(cellNode);
	const rows: TableCell[][] = [];
	let cursor = index + 2;
	while (cursor < lines.length) {
		const row = lines[cursor] as SourceLine;
		if (isBlank(row) || !row.text.includes('|')) break;
		const cells = splitRow(row);
		// `align` is built from the header and has exactly one entry per header column,
		// which is what `Table.align` promises. A row with a different number of cells
		// breaks that promise silently: a renderer reading `align[column]` for the extra
		// cell gets `undefined` where the contract says `TableAlign | null`. Reported at
		// the row rather than dropped, because a row with a stray pipe in it is a typo and
		// the author is the one who can see which cell was meant.
		if (cells.length !== headerCells.length) {
			helpers.problem(
				'table-header-required',
				row,
				`This row has ${cells.length} cells and the header has ${headerCells.length}.`,
				'Give every row the same number of cells as the header. An extra cell has no column to be aligned against, and a missing one shifts everything after it into the wrong column.',
			);
		}
		rows.push(cells.map(cellNode));
		cursor += 1;
	}

	if (headerCells.some((cell) => cell.text === '')) {
		helpers.problem(
			'table-header-required',
			headerLine,
			'A table has a header cell with no text in it.',
			'Name every column. A blank header is a column a screen reader announces as nothing and a search result cannot label.',
		);
	}
	if (rows.length > context.config.budgets.tableRowsMax) {
		helpers.problem(
			'page-size',
			headerLine,
			`This table has ${rows.length} rows and the budget is ${context.config.budgets.tableRowsMax}.`,
			'Split it, or move the data behind a link. A table this long is a database with no query.',
		);
	}

	const table: Table = { type: 'table', align: alignment, header, rows };
	helpers.record(table, headerLine);
	return { table, next: cursor };
}

function listBlock(
	lines: readonly SourceLine[],
	index: number,
	indent: number,
	context: BlockContext,
	helpers: { record: RecordFn },
): { list: ListNode; next: number } {
	const first = lines[index] as SourceLine;
	const body = first.text.slice(indent);
	const isOrdered = ORDERED_MARKER.test(body);
	const startNumber = isOrdered ? Number((ORDERED_MARKER.exec(body) as RegExpExecArray)[1]) : 1;

	interface Collected {
		marker: SourceLine;
		/** Columns the marker occupies, so continuation lines dedent by the right amount. */
		contentIndent: number;
		content: SourceLine[];
		checked?: boolean;
	}
	const collected: Collected[] = [];
	let loose = false;
	let cursor = index;
	let sawBlank = false;

	while (cursor < lines.length) {
		const line = lines[cursor] as SourceLine;
		if (isBlank(line)) {
			sawBlank = true;
			cursor += 1;
			continue;
		}
		const own = indentOf(line.text);
		const text = line.text.slice(own);
		const marker = isOrdered ? ORDERED_MARKER.exec(text) : BULLET_MARKER.exec(text);

		if (own === indent && marker !== null && text.slice(marker[0].length).trim() !== '') {
			// A blank line between two items is what makes a list loose. Trailing blanks
			// after the last item are not, which is why this is recorded when the next item
			// arrives rather than counted at the end.
			if (sawBlank && collected.length > 0) loose = true;
			sawBlank = false;
			const contentIndent = indent + marker[0].length;
			const rest = shift(line, contentIndent);
			const task = TASK_MARKER.exec(rest.text);
			const item: Collected = { marker: line, contentIndent, content: [] };
			if (task !== null) {
				item.checked = (task[1] as string).toLowerCase() === 'x';
				item.content.push(shift(rest, task[0].length));
			} else {
				item.content.push(rest);
			}
			collected.push(item);
			cursor += 1;
			continue;
		}

		const current = collected.at(-1);
		if (current === undefined) break;
		if (own < current.contentIndent) break;
		if (sawBlank) {
			// A blank line inside an item with content after it also makes the list loose,
			// and the blank has to survive into the item so the two halves stay two blocks.
			loose = true;
			current.content.push({ text: '', line: line.line - 1, column: 1 });
			sawBlank = false;
		}
		current.content.push(shift(line, current.contentIndent));
		cursor += 1;
	}

	const items: ListItem[] = collected.map((entry) => {
		const item: ListItem = { type: 'listItem', children: [] };
		if (entry.checked !== undefined) item.checked = entry.checked;
		item.children = parseBlocks(entry.content, { ...context, within: 'a list item' });
		return helpers.record(item, entry.marker);
	});

	const list: ListNode = {
		type: 'list',
		style: isOrdered ? 'ordered' : 'bullet',
		tight: !loose,
		children: items,
	};
	if (isOrdered && startNumber !== 1) list.start = startNumber;
	helpers.record(list, first);
	return { list, next: cursor };
}
