/**
 * The rules that read one compiled page.
 *
 * Everything here needs the tree, the front matter or the budgets, which is what
 * separates it from `prose.ts`: those rules read what a reader reads and know nothing
 * about the structure it came from. Splitting them that way is what lets the prose pack
 * be exported for another repository's scripts to run, since it needs no compiler.
 *
 * The parser and the project loader emit their own findings as they go, and they are
 * not repeated here. A rule in this file is one that can only be decided once the page
 * is whole.
 */

import {
	WRAPPING_BLOCK_TYPES,
	isPositionedFigureKind,
	type Block,
	type BlockType,
	type Figure,
	type ImageNode,
	type Inline,
	type PositionedFigureKind,
	type WrappingBlockType,
} from '../../../../src/contracts/ast.js';
import { inlineText } from '../../../../src/ast/text.js';
import type { Locale } from '../../../../src/contracts/locales.js';
import type { CompiledPage } from '../../../../src/contracts/page.js';
import type { DocsProjectConfig } from '../../../../src/contracts/project.js';
import { THEME_TOKENS } from '../../../../src/contracts/theme.js';

import { SCRIPT_TYPE, type Script } from '../../theme/stylesheet.js';
import { isWide } from '../markdown/fold.js';
import { locate, positionAt, raw, type ParsedDocument, type RawFinding } from '../types.js';

export interface PageRuleContext {
	config: DocsProjectConfig;
	page: CompiledPage;
	parsed: ParsedDocument;
	/** Relative to `docs/site/`. */
	file: string;
	locale: Locale;
}

/**
 * The explicit bidirectional controls, as code points with names.
 *
 * U+200F is deliberately absent. It is a mark rather than an embedding: it has no
 * closing partner, it cannot be unbalanced, and the Arabic pages carry it on purpose to
 * fix the visual order of a line mixing Arabic with a Latin product name. A rule that
 * counted it would report every correct Arabic page in the corpus.
 */
const BIDI_CONTROLS = [
	{ codePoint: 0x202a, name: 'left-to-right embedding', opens: true },
	{ codePoint: 0x202b, name: 'right-to-left embedding', opens: true },
	{ codePoint: 0x202d, name: 'left-to-right override', opens: true },
	{ codePoint: 0x202e, name: 'right-to-left override', opens: true },
	{ codePoint: 0x202c, name: 'pop directional formatting', opens: false },
	{ codePoint: 0x2066, name: 'left-to-right isolate', opens: true },
	{ codePoint: 0x2067, name: 'right-to-left isolate', opens: true },
	{ codePoint: 0x2068, name: 'first strong isolate', opens: true },
	{ codePoint: 0x2069, name: 'pop directional isolate', opens: false },
] as const;

const SENTENCE_ENDINGS = ['.', '!', '?', '。', '！', '？', '؟', '।', '۔'];

/** The full stop of each language that does not end a sentence with the Latin one. */
const FULL_STOP: Partial<Record<Locale, string>> = {
	zh: '。',
	'zh-Hant': '。',
	ja: '。',
	hi: '।',
	bn: '।',
	ur: '۔',
};

/** Languages that end a sentence with a space and no mark, so there is nothing to look for. */
const NO_FULL_STOP: ReadonlySet<Locale> = new Set<Locale>(['th']);

/**
 * The widest a table cell's visible text may be, in display columns, before
 * `table-cell-width` suggests folding some of it, in a table of three or more columns.
 *
 * A row is as tall as its tallest cell, so one long note pushes every status in the row,
 * and every row after it, down the screen. The limit is for the cells that ran to dozens of
 * lines, and it is not a promise that every row is short: measured on hex-web's production
 * build at 1280px, the Notes column of hex-nfc's seven-column matrix is 186px wide, about 19
 * columns a line, so a 163-column lead there is nine lines and two hundred would be ten.
 * Before folding, 9 of that matrix's Notes cells were over the limit in English and 15 in
 * Spanish, the longest 2321 and 3002 columns.
 *
 * A table of one or two columns gets twice as much, `TABLE_CELL_COLUMNS_MAX_PAIR`, because
 * its last column takes most of the measure. hex-nfc's privacy page says what the camera is
 * used for and that frames are never saved in 202 Japanese columns, which is two lines
 * there. Held to the narrow limit, the warning's only remedy would have been to fold the
 * guarantee the page exists to state.
 *
 * Columns rather than characters, because a floor or a ceiling measured in characters is
 * a measurement of Latin: a Japanese character is drawn twice as wide as a Latin letter,
 * so counting it once would let a Japanese cell grow twice as tall before the rule
 * noticed. Counting wide characters twice is what makes one number mean one height in
 * every language.
 */
export const TABLE_CELL_COLUMNS_MAX = 200;

/** The same limit for a table of one or two columns. `TABLE_CELL_COLUMNS_MAX` says why. */
export const TABLE_CELL_COLUMNS_MAX_PAIR = 400;

/** Characters that take no column of their own: variation selectors, marks, joiners, bidi controls. */
const ZERO_WIDTH = /[\p{M}\u200b-\u200f\u2060-\u2069\ufe00-\ufe0f\ufeff]/u;

/** Emoji, which are drawn two columns wide like CJK. A joined sequence counts each part. */
const PICTOGRAPH = /\p{Extended_Pictographic}/u;

function columnsOf(text: string): number {
	let columns = 0;
	for (const character of text) {
		if (ZERO_WIDTH.test(character)) continue;
		columns += isWide(character) || PICTOGRAPH.test(character) ? 2 : 1;
	}
	return columns;
}

/**
 * What a reader sees of a run of inline text before unfolding anything, in display columns,
 * and that text, for an excerpt.
 *
 * A `more` counts as the two columns of its question mark and nothing else: folding the
 * long part of a note is the remedy `table-cell-width` suggests, so counting the folded text
 * would report the fix as the problem, and beside a figure the folded text is not there to
 * fill the column either. A status and an image count as two, the size they are drawn at.
 */
function visibleColumns(nodes: readonly Inline[]): { columns: number; text: string } {
	let columns = 0;
	let text = '';
	const walk = (children: readonly Inline[]): void => {
		for (const node of children) {
			switch (node.type) {
				case 'text':
				case 'inlineCode':
					columns += columnsOf(node.value);
					text += node.value;
					break;
				case 'emphasis':
				case 'strong':
				case 'strikethrough':
				case 'link':
					walk(node.children);
					break;
				case 'status':
				case 'image':
				case 'more':
					columns += 2;
					break;
				case 'break':
					text += ' ';
					break;
				default: {
					const unknown: never = node;
					throw new Error(`visibleColumns: no width for ${JSON.stringify(unknown)}.`);
				}
			}
		}
	};
	walk(nodes);
	return { columns, text };
}

/** What a block that is not text is called, in a finding about the empty column beside a figure. */
const BLOCK_NOUNS: Record<Exclude<BlockType, WrappingBlockType>, string> = {
	heading: 'heading',
	code: 'code fence',
	blockquote: 'quotation',
	callout: 'callout',
	table: 'table',
	figure: 'figure',
	thematicBreak: 'thematic break',
	steps: 'procedure',
};

const WRAPPING: ReadonlySet<BlockType> = new Set<BlockType>(WRAPPING_BLOCK_TYPES);

type WrappingBlock = Extract<Block, { type: WrappingBlockType }>;

function isWrapping(block: Block): block is WrappingBlock {
	return WRAPPING.has(block.type);
}

/** A token's `rem` fallback in CSS pixels at the default root size, which is what the estimate is for. */
function remPixels(name: string): number {
	const fallback = THEME_TOKENS.find((token) => token.name === name)?.fallback ?? '';
	const rem = /^(\d+(?:\.\d+)?)rem$/.exec(fallback);
	if (rem === null) throw new Error(`The ${name} token's fallback, "${fallback}", is not in rem.`);
	return Number(rem[1]) * 16;
}

/** The reading measure and the widest a figure beside the text is drawn, in CSS pixels. */
const MEASURE_PX = remPixels('measure');
const FLOAT_PX = remPixels('float-size');
/**
 * The space between a square figure and its text, 1.5rem. A cutout's text comes nearer, 1rem
 * out from its outline, and is estimated as a square one: the outline only ever gives its
 * text more room, so the square estimate is the one that warns first.
 */
const GAP_PX = 24;
/** A list's indent, the `padding-inline-start` its markers sit in. */
const LIST_INDENT_PX = 24;
/** The space between two blocks, and between two list items, which a paragraph's end margin makes. */
const BLOCK_GAP_PX = 16;
/** How far down the figure starts, so its top lines up with the first line's capitals. */
const FLOAT_TOP_PX = 6;
/** A caption's distance from its image, and its size relative to the body. */
const CAPTION_GAP_PX = 8;
const CAPTION_SCALE = 0.875;
/** How many body lines of empty column beside a figure are allowed before the warning. */
const WRAP_VOID_LINES = 4;

/**
 * Display columns per pixel of text column, by script, measured beside a 16rem figure at the
 * 42rem measure on hex-web's production fonts in Chrome: in a 392px column, English set 40
 * characters a line, Spanish and French 41, Brazilian Portuguese 39, Arabic 47, and Japanese
 * and Chinese 25 and 26, each two columns wide. Measured rather than derived from a font
 * size, because the scripts are set in different families.
 *
 * The last three were measured the same way over this package's own strings, in the faces macOS
 * sets each script in, which is what a site with no face of its own for them draws: in a 392px
 * column, Hindi set 44 columns a line and Bengali 39, Thai 43, and Greek and Ukrainian 45 and
 * 46. Hebrew set 54, so its estimate runs a little long, which is the side that does not warn.
 */
const COLUMNS_PER_PX: Record<Script, number> = {
	latin: 0.102,
	arabic: 0.12,
	cjk: 0.13,
	indic: 0.106,
	thai: 0.108,
	system: 0.115,
};

function scriptOf(locale: Locale): Script {
	for (const [script, type] of Object.entries(SCRIPT_TYPE) as [
		Script,
		{ locales: readonly Locale[] },
	][]) {
		if (type.locales.includes(locale)) return script;
	}
	return 'latin';
}

/** A script's body line, in CSS pixels: its line height times its font size. */
function linePixels(script: Script): number {
	const type = SCRIPT_TYPE[script];
	return Number(type.lineHeight) * Number(type.fontSize.replace(/rem$/, '')) * 16;
}

/** The display columns of the prose in each paragraph of a list item, nested lists included. */
function itemColumns(blocks: readonly Block[]): number {
	let columns = 0;
	for (const block of blocks) {
		if (block.type === 'paragraph') columns += visibleColumns(block.children).columns;
		else if (block.type === 'list') {
			for (const item of block.children) columns += itemColumns(item.children);
		}
	}
	return columns;
}

/**
 * How tall a figure beside the text stands, and how far down the column the text beside it
 * reaches, in CSS pixels, for the full 42rem column in the page's own language. What it
 * stopped at is the first block that is not text, or the end of the page.
 *
 * An estimate: lines are counted as display columns over a measured number of columns a
 * line, which is right on average and wrong for a line that breaks early before a long word.
 * The figure is drawn at its own width up to the float size, never stretched.
 */
function wrapEstimate(
	figure: Figure,
	after: readonly Block[],
	script: Script,
): { figure: number; text: number; line: number; stop: Exclude<Block, WrappingBlock> | undefined } {
	const perPx = COLUMNS_PER_PX[script];
	const line = linePixels(script);
	const width = Math.min(figure.image.width, FLOAT_PX);
	const height = (width * figure.image.height) / figure.image.width;
	let caption = 0;
	if (figure.caption !== undefined) {
		const perCaptionLine = Math.max(1, Math.floor((width * perPx) / CAPTION_SCALE));
		const lines = Math.ceil(visibleColumns(figure.caption).columns / perCaptionLine);
		caption = CAPTION_GAP_PX + lines * line * CAPTION_SCALE;
	}
	const tall = FLOAT_TOP_PX + height + caption;

	const side = MEASURE_PX - width - GAP_PX;
	const perLine = Math.max(1, Math.floor(side * perPx));
	const perItemLine = Math.max(1, Math.floor((side - LIST_INDENT_PX) * perPx));
	let text = 0;
	let blocks = 0;
	for (const block of after) {
		if (!isWrapping(block)) return { figure: tall, text, line, stop: block };
		if (text >= tall) break;
		if (blocks > 0) text += BLOCK_GAP_PX;
		blocks += 1;
		if (block.type === 'paragraph') {
			text += Math.ceil(visibleColumns(block.children).columns / perLine) * line;
		} else if (block.type === 'list') {
			block.children.forEach((item, index) => {
				if (index > 0) text += BLOCK_GAP_PX;
				text += Math.ceil(itemColumns(item.children) / perItemLine) * line;
			});
		}
	}
	return { figure: tall, text, line, stop: undefined };
}

/**
 * `figure-wrap-text` and `figure-wrap-length`, over the top level of a page, which is the
 * only place the parser lets a figure beside the text stand.
 *
 * The first is the certain half: a figure followed by anything but a paragraph or a list
 * has nothing beside it at all. The second is the estimate, and is not asked of a figure the
 * first has already reported, because "nothing beside it" already says everything "not
 * enough beside it" would.
 */
function wrapFindings(context: PageRuleContext): RawFinding[] {
	const { page, parsed, file, locale } = context;
	const findings: RawFinding[] = [];
	const script = scriptOf(locale);
	page.body.forEach((block, index) => {
		if (block.type !== 'figure' || !isPositionedFigureKind(block.kind)) return;
		const kind: PositionedFigureKind = block.kind;
		const next = page.body[index + 1];
		if (next === undefined || !isWrapping(next)) {
			findings.push(
				raw(
					'figure-wrap-text',
					locate(parsed.origins, block, file),
					locale,
					next === undefined
						? `This ${kind} has nothing beside it: it is the last block on the page.`
						: `This ${kind} has nothing beside it: the next block is a ${BLOCK_NOUNS[next.type]}, which starts below it.`,
					{
						remediation:
							'Put the marker directly above the paragraph it should sit beside, or open it as ":::figure[...]" to draw it in the column. Only paragraphs and lists wrap beside a figure at one side.',
					},
				),
			);
			return;
		}
		const estimate = wrapEstimate(block, page.body.slice(index + 1), script);
		if (estimate.figure - estimate.text <= WRAP_VOID_LINES * estimate.line) return;
		const tall = Math.round(estimate.figure / estimate.line);
		const fills = Math.round(estimate.text / estimate.line);
		const before =
			estimate.stop === undefined
				? 'the page ends'
				: `the ${BLOCK_NOUNS[estimate.stop.type]} that starts below it`;
		findings.push(
			raw(
				'figure-wrap-length',
				locate(parsed.origins, block, file),
				locale,
				`This ${kind} stands about ${tall} lines tall, and the text beside it fills about ${fills} before ${before}.`,
				{
					remediation:
						'Move the marker above a longer passage, crop the image, shorten its caption, or open it as ":::figure[...]". Each language is estimated on its own, so a translation that runs shorter than its source can need its own fix.',
				},
			),
		);
	});
	return findings;
}

export function pageFindings(context: PageRuleContext): RawFinding[] {
	const { config, page, parsed, file, locale } = context;
	const findings: RawFinding[] = [];
	const budgets = config.budgets;
	const titleLine = parsed.frontMatter.keyLines.title;
	const descriptionLine = parsed.frontMatter.keyLines.description;

	if (page.title.length > budgets.titleMax) {
		findings.push(
			raw(
				'title-length',
				titleLine === undefined ? { kind: 'file', file } : { kind: 'file', file, line: titleLine },
				locale,
				`The title is ${page.title.length} characters and the budget is ${budgets.titleMax}.`,
				{
					remediation:
						'Shorten it. A search result truncates past this anyway, so the characters beyond the budget are only visible in the source.',
					excerpt: page.title,
				},
			),
		);
	}

	if (page.description.length > budgets.descriptionMax) {
		findings.push(
			raw(
				'description-length',
				descriptionLine === undefined
					? { kind: 'file', file }
					: { kind: 'file', file, line: descriptionLine },
				locale,
				`The description is ${page.description.length} characters and the budget is ${budgets.descriptionMax}.`,
				{
					remediation:
						'Shorten it. There is a maximum and no minimum on purpose: a floor measured in characters rejects correct Japanese, where character density is roughly double English.',
					excerpt: page.description,
				},
			),
		);
	}

	if (
		page.description !== '' &&
		!NO_FULL_STOP.has(locale) &&
		!SENTENCE_ENDINGS.some((end) => page.description.endsWith(end))
	) {
		findings.push(
			raw(
				'description-is-a-sentence',
				descriptionLine === undefined
					? { kind: 'file', file }
					: { kind: 'file', file, line: descriptionLine },
				locale,
				'The description does not end in a full stop.',
				{
					remediation:
						'Write one sentence. It is read aloud by a search result and by llms.txt, both of which run it into whatever follows.',
					excerpt: page.description,
					suggestion: `${page.description}${FULL_STOP[locale] ?? '.'}`,
				},
			),
		);
	}

	for (const segment of parsed.prose) {
		let depth = 0;
		// The offset of the first control that is still open, so the unclosed message below
		// can point at it rather than at the start of the paragraph.
		let openedAt: number | undefined;
		// Walked by UTF-16 index, not by code point. `positionAt` reads `SourceRun` offsets
		// and lengths, which are built from `String.prototype.length` and are therefore
		// UTF-16 units, so a code-point index handed to it shifts the reported column one to
		// the left for every astral character earlier in the same paragraph. This rule is an
		// error whose own remediation says the damage is invisible in a diff, which makes
		// the column the only thing pointing at the character. Every member of
		// `BIDI_CONTROLS` is BMP and one unit wide, so the two indices differ only because
		// of the other characters around them.
		const text = segment.folded.text;
		for (let index = 0; index < text.length; index += 1) {
			const character = text[index] as string;
			const control = BIDI_CONTROLS.find((entry) => entry.codePoint === character.codePointAt(0));
			if (control === undefined) continue;
			if (control.opens && depth === 0) openedAt = index;
			depth += control.opens ? 1 : -1;
			if (depth >= 0) continue;
			const position = positionAt(segment.folded, segment.file, index);
			findings.push(
				raw(
					'bidi-balance',
					{ kind: 'file', file: position.file, line: position.line, column: position.column },
					locale,
					`A ${control.name} with nothing open before it.`,
					{
						remediation:
							'Balance the controls, or delete them. An unbalanced control leaks the reversed direction into the rest of the page, and only a reader of that language sees it.',
					},
				),
			);
			depth = 0;
			openedAt = undefined;
		}
		if (depth > 0) {
			// The first opener that is still open, not offset zero. The message says the
			// controls are "opened here", and offset zero is the start of the paragraph,
			// which for a hard-wrapped paragraph is a different line from the one that has
			// the problem.
			const position = positionAt(segment.folded, segment.file, openedAt ?? 0);
			findings.push(
				raw(
					'bidi-balance',
					{ kind: 'file', file: position.file, line: position.line, column: position.column },
					locale,
					`${depth} bidirectional ${depth === 1 ? 'control is' : 'controls are'} opened here and never closed.`,
					{
						remediation:
							'Close each one. The direction leaks into everything after it on the page, including the navigation.',
					},
				),
			);
		}
	}

	findings.push(...wrapFindings(context));

	walkBlocks(page.body, 1, (block, depth) => {
		if (depth > budgets.nestingDepthMax) {
			findings.push(
				raw(
					'page-size',
					locate(parsed.origins, block, file),
					locale,
					`Block nesting reaches ${depth}, and the budget is ${budgets.nestingDepthMax}.`,
					{
						remediation:
							'Flatten the structure. Nesting this deep is unreadable on a phone and unrenderable in a right-to-left column.',
					},
				),
			);
		}

		if (block.type === 'code') {
			const bytes = Buffer.byteLength(
				block.lines.map((line) => line.tokens.map((token) => token.text).join('')).join('\n'),
			);
			if (bytes > budgets.codeFenceBytesMax) {
				findings.push(
					raw(
						'page-size',
						locate(parsed.origins, block, file),
						locale,
						`A code fence is ${bytes} bytes and the budget is ${budgets.codeFenceBytesMax}.`,
						{
							remediation:
								'Excerpt it and link the file. A listing this long is a file, and a reader scrolls past it either way.',
						},
					),
				);
			}
		}

		// Two items is enough. Three was the first threshold and it let the registry's own
		// bad example through, which is what a test that runs the examples is for: a rule
		// whose documented example does not trip it is a rule nobody can check by reading.
		// The corpus has no list at all whose every item opens bold, so two costs nothing.
		if (block.type === 'list' && block.children.length >= 2) {
			const allBold = block.children.every((item) => {
				const first = item.children[0];
				if (first === undefined || first.type !== 'paragraph') return false;
				return first.children[0]?.type === 'strong';
			});
			if (allBold) {
				findings.push(
					raw(
						'no-bolded-bullet-leadins',
						locate(parsed.origins, block, file),
						locale,
						'Every item in this list opens with a bolded lead-in.',
						{
							remediation:
								'Bold the one or two that carry a term worth scanning for, or none. A bolded lead-in on every bullet is one of the structural tells the house rules name, and it stops the bold meaning anything.',
						},
					),
				);
			}
		}

		if (block.type === 'table') {
			const limit = block.header.length <= 2 ? TABLE_CELL_COLUMNS_MAX_PAIR : TABLE_CELL_COLUMNS_MAX;
			for (const cell of [...block.header, ...block.rows.flat()]) {
				const visible = visibleColumns(cell.children);
				if (visible.columns <= limit) continue;
				findings.push(
					raw(
						'table-cell-width',
						locate(parsed.origins, cell, file),
						locale,
						`This table cell is ${visible.columns} columns wide and the limit for a table of ${block.header.length} columns is ${limit}.`,
						{
							remediation:
								'Keep the lead a reader scans the column for, and fold the rest into ":more[...]" at a sentence boundary. A row is as tall as its tallest cell, so one long note pushes the whole table down the screen. The folded text is still searchable and is shown inline in print and with no script.',
							excerpt: Array.from(visible.text).slice(0, 80).join(''),
						},
					),
				);
			}
		}

		for (const image of imagesIn(block)) {
			if (image.alt.trim() !== '') continue;
			findings.push(
				raw(
					'alt-text-required',
					locate(parsed.origins, image, file),
					locale,
					'This image has no text alternative.',
					{
						remediation:
							'Describe what the image shows, in a sentence. A documentation screenshot with no alternative text is the single most common accessibility failure in a manual.',
						excerpt: image.src,
					},
				),
			);
		}
	});

	return findings;
}

function imagesIn(block: Block): ImageNode[] {
	if (block.type === 'figure') return [block.image];
	const found: ImageNode[] = [];
	const walk = (nodes: readonly Inline[]): void => {
		for (const node of nodes) {
			if (node.type === 'image') found.push(node);
			else if (
				node.type === 'emphasis' ||
				node.type === 'strong' ||
				node.type === 'strikethrough' ||
				node.type === 'link' ||
				node.type === 'more'
			) {
				walk(node.children);
			}
		}
	};
	if (block.type === 'paragraph' || block.type === 'heading') walk(block.children);
	if (block.type === 'table') {
		for (const cell of block.header) walk(cell.children);
		for (const row of block.rows) for (const cell of row) walk(cell.children);
	}
	return found;
}

/** Every block, with its nesting depth, so a budget can be applied to the structure. */
function walkBlocks(
	blocks: readonly Block[],
	depth: number,
	visit: (block: Block, depth: number) => void,
): void {
	for (const block of blocks) {
		visit(block, depth);
		switch (block.type) {
			case 'list':
				for (const item of block.children) walkBlocks(item.children, depth + 1, visit);
				break;
			case 'blockquote':
			case 'callout':
				walkBlocks(block.children, depth + 1, visit);
				break;
			case 'steps':
				for (const step of block.children) walkBlocks(step.children, depth + 1, visit);
				break;
			default:
				break;
		}
	}
}

/** The heading text of a page, for the parity comparison, in document order. */
export function headingTexts(page: CompiledPage): string[] {
	return page.headings.map((heading) => heading.text);
}
