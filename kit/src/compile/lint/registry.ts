/**
 * The rule registry: every configurable rule, what it is for and what it costs to
 * ignore.
 *
 * One entry per member of `LINT_RULE_IDS`, pinned with `satisfies Record<LintRuleId,
 * RuleDefinition>` so a rule added to the contract without an entry here fails the
 * typecheck by name rather than producing findings with no title and no consequence.
 *
 * `consequence` is copied onto every finding the rule produces, which is why it is
 * written as what breaks rather than as a restatement of the title. `diagnostics.ts`
 * puts the reasoning the other way round: an agent that has to ask why will instead
 * guess, and a guess about a house rule is how the rule gets disabled.
 *
 * **Severities are chosen against what a false positive costs.** `error` blocks a
 * publish, so it belongs to the rules that report a definite defect: a broken link,
 * front matter that does not validate, a construct this AST major cannot carry, an SVG
 * that would be a same-origin document on the consuming site. Every heuristic rule, the
 * ones that read rhythm and word choice, defaults to `warning` or `info`, because the
 * alternative is a project whose build is blocked by a sentence a human would have let
 * through. The floor is a floor and not a ceiling: a project that has finished
 * translating, or that wants its own prose held tighter, raises what it likes.
 */

import type { FindingCategory, Severity } from '../../../../src/contracts/diagnostics.js';
import type { Locale } from '../../../../src/contracts/locales.js';
import type { LintConfig } from '../../../../src/contracts/project.js';
import {
	type CheckId,
	type LintRuleId,
	type RuleDefinition,
	isProtectedRule,
} from '../../../../src/contracts/lint.js';

/**
 * The banned characters used in the examples, written as escapes.
 *
 * The same trick `BANNED_CHARACTERS` uses in `lint.ts`, for the same reason: this
 * repository lints its own source for these characters, and a literal here would flag
 * the file that describes the rule against them. An exemption for "the file that
 * declares the rule" is the hole that later swallows a real hit.
 */
const EM_DASH = '\u2014';
const EN_DASH = '\u2013';
const RIGHTWARDS_ARROW = '\u2192';

export const RULE_DEFINITIONS = {
	// -------------------------------------------------------------------------
	// structure
	// -------------------------------------------------------------------------

	'no-h1-in-body': {
		id: 'no-h1-in-body',
		category: 'structure',
		defaultSeverity: 'error',
		title: 'Start the body at heading level two.',
		consequence:
			'The page title is already rendered as the only h1. A second one gives the page two document outlines, which is what a screen reader and a search crawler each read to decide what the page is about.',
		examples: [
			{ bad: '# Scan your first tag', good: '## Scan your first tag' },
			{ bad: '# Errors', good: '## Errors' },
		],
	},
	'heading-depth': {
		id: 'heading-depth',
		category: 'structure',
		defaultSeverity: 'warning',
		title: 'Keep headings within the depth the table of contents can show.',
		consequence:
			'A heading below the configured depth is invisible in the table of contents and in the search index heading list, so the section exists on the page and nowhere a reader can find it.',
		examples: [
			{ bad: '###### Lock bytes', good: '### Lock bytes' },
			{ bad: '##### Antenna position', good: '#### Antenna position' },
		],
	},
	'heading-order': {
		id: 'heading-order',
		category: 'structure',
		defaultSeverity: 'warning',
		title: 'Do not skip a heading level.',
		consequence:
			'A jump from level two to level four leaves a hole in the outline, and the table of contents renders the deeper heading as a sibling of the shallower one, which reads as a flat list of unrelated sections.',
		examples: [
			{ bad: '## Errors\n\n#### Retry behaviour', good: '## Errors\n\n### Retry behaviour' },
		],
	},
	'no-raw-html': {
		id: 'no-raw-html',
		category: 'structure',
		defaultSeverity: 'error',
		title: 'Write markdown, not HTML.',
		consequence:
			'There is no html node in the AST and no dangerouslySetInnerHTML in the renderer, so the tag is dropped rather than rendered. The words inside it survive and the markup silently does not, which is a published page missing the thing the author was trying to say.',
		examples: [
			{
				bad: 'Wrap the value in <span class="chip"> before printing it.',
				good: 'Wrap the value in a chip before printing it.',
			},
		],
	},
	'code-fence-language': {
		id: 'code-fence-language',
		category: 'structure',
		defaultSeverity: 'error',
		title: 'Label every code fence with a language from the project allowlist.',
		consequence:
			'An unlabelled fence renders unhighlighted and nothing on the page says whether that was intended, so a typo in the language name looks exactly like a deliberate plain block. Fences that really are not code take the plain language, which is the member that exists for them.',
		examples: [
			{
				bad: '```\nlet session = TagSession()\n```',
				good: '```swift\nlet session = TagSession()\n```',
			},
			{ bad: '```swfit\nlet x = 1\n```', good: '```swift\nlet x = 1\n```' },
		],
	},
	'table-header-required': {
		id: 'table-header-required',
		category: 'structure',
		defaultSeverity: 'error',
		title: 'Name every column in a table header.',
		consequence:
			'A blank header cell is a column a screen reader announces as nothing and a search result cannot label, and the support matrix is exactly the page where that matters. GFM makes the header row itself mandatory, so an unnamed column is the failure that is actually reachable.',
		examples: [
			{
				bad: '| Chip |  |\n| --- | --- |\n| NTAG213 | 144 |',
				good: '| Chip | User memory |\n| --- | --- |\n| NTAG213 | 144 |',
			},
		],
	},
	'table-cell-width': {
		id: 'table-cell-width',
		category: 'structure',
		defaultSeverity: 'warning',
		title: 'Fold a long table cell behind :more[...].',
		consequence:
			'A row is as tall as its tallest cell, so one long note pushes every status beside it, and every row after it, down the screen. The reader scanning the column for a yes or a no loses the row they were reading. A warning rather than an error, because the page is still correct.',
		examples: [
			{
				bad: `| Chip | Read | Notes |\n| --- | --- | --- |\n| NTAG213 | Yes | 144 bytes user memory. ${'Write protection confirmed on real tags after the September rework, read protection not yet run on the reworked code, and the lock pass re-run on the reworked sequence. '.repeat(2)}|`,
				good: '| Chip | Read | Notes |\n| --- | --- | --- |\n| NTAG213 | Yes | 144 bytes user memory. :more[Write protection confirmed on real tags after the September rework.] |',
			},
		],
	},
	'figure-wrap-text': {
		id: 'figure-wrap-text',
		category: 'structure',
		defaultSeverity: 'error',
		title: 'Follow a figure beside the text with the paragraph it sits beside.',
		consequence:
			'Only paragraphs and lists wrap beside a figure at one side. A heading, table, code fence, callout, quotation, procedure, thematic break or another figure starts below it, so a figure followed by one of them, or by nothing, has an empty column beside it and the page reads as if something failed to load. An error rather than a warning, because that is true in every language and at every width where the figure floats.',
		examples: [
			{
				bad: ':::figure-end[A sticker tag.]\n![A round sticker tag](../../../assets/scan-screen.png)\n:::\n\n## Next section',
				good: ':::figure-end[A sticker tag.]\n![A round sticker tag](../../../assets/scan-screen.png)\n:::\n\nThe coil around the edge is the antenna.\n\n## Next section',
			},
		],
	},
	'figure-wrap-length': {
		id: 'figure-wrap-length',
		category: 'structure',
		defaultSeverity: 'warning',
		title: 'Give a figure beside the text enough text to stand beside.',
		consequence:
			"The text beside a figure at one side stops at the next heading, table or callout, which starts below the figure. When the text is much shorter than the figure is tall, the column beside the lower part of the figure is left empty. A warning rather than an error, because the length is an estimate, made for the full 42rem column in the page's own language.",
		examples: [
			{
				bad: ':::figure-end[A sticker tag.]\n![A round sticker tag](../../../assets/scan-screen.png)\n:::\n\nHold it still.\n\n## Next section',
				good: `:::figure-end[A sticker tag.]\n![A round sticker tag](../../../assets/scan-screen.png)\n:::\n\n${'The coil around the edge is the antenna, and the chip sits at its centre. '.repeat(6)}\n\n## Next section`,
			},
		],
	},
	'page-size': {
		id: 'page-size',
		category: 'structure',
		defaultSeverity: 'error',
		title: 'Keep a compiled page under the project byte budget.',
		consequence:
			'The bundle is read at build time by the consuming site, so an unbounded page does not make a slow page. It makes a build that times out on a self-hosted box at deploy time, and the deploy reports a failure with no obvious cause.',
		examples: [
			{
				bad: 'One page carrying every chip datasheet inline.',
				good: 'A page per chip family, linked from the matrix.',
			},
		],
	},
	'unsupported-syntax': {
		id: 'unsupported-syntax',
		category: 'structure',
		defaultSeverity: 'error',
		title: 'Use only the source spellings this AST major can carry.',
		consequence:
			'A construct the AST cannot represent is dropped, not rendered. The page publishes with a hole in it and nothing on the page says why, which is why this rule is protected: a project that switched it off would ship those holes silently.',
		examples: [
			{ bad: 'The threshold is $$x > 3$$.', good: 'The threshold is `x > 3`.' },
			{ bad: ':::aside[Note]\nText.\n:::', good: ':::note[Note]\nText.\n:::' },
			{ bad: '## Write :more[the first] record', good: '## Write the first record' },
			{
				bad: ':::figure-right[A sticker tag.]\n![A round sticker tag](../../../assets/scan-screen.png)\n:::',
				good: ':::figure-end[A sticker tag.]\n![A round sticker tag](../../../assets/scan-screen.png)\n:::',
			},
			{
				bad: ':::tight-end\n![A key fob](../../../assets/scan-screen.png)\n:::',
				good: ':::figure-end\n![A key fob](../../../assets/scan-screen.png)\n:::',
			},
		],
	},

	// -------------------------------------------------------------------------
	// config
	// -------------------------------------------------------------------------

	'front-matter-invalid': {
		id: 'front-matter-invalid',
		category: 'config',
		defaultSeverity: 'error',
		title: 'Give every page front matter that validates.',
		consequence:
			'Front matter carries the title, the description and the translation state. A page that does not validate cannot be indexed, cannot be listed in the navigation and cannot be told apart from a page nobody has translated.',
		examples: [
			{
				bad: '---\ntitle:\n---',
				good: '---\ntitle: Chip support matrix\ndescription: Which chips work.\n---',
			},
		],
	},
	'title-length': {
		id: 'title-length',
		category: 'config',
		defaultSeverity: 'error',
		title: 'Keep the title inside the project title budget.',
		consequence:
			'A title longer than the budget is truncated in a search result and in the browser tab, so the part of it that identifies the page is the part the reader never sees.',
		examples: [
			{
				bad: 'Everything you could possibly need to know about reading and writing NFC tags with this application on an iPhone',
				good: 'Reading and writing NFC tags',
			},
		],
	},
	'description-length': {
		id: 'description-length',
		category: 'config',
		defaultSeverity: 'error',
		title: 'Keep the description inside the project description budget.',
		consequence:
			'The description is the meta description and the search result snippet. Over the budget it is cut mid sentence, and the cut lands in a different place in each of the seven languages.',
		examples: [
			{
				bad: 'A description that keeps going well past the point where a search engine stops printing it, and then keeps going again, and then adds one more clause for good measure so that nothing after the first line survives.',
				good: 'Which NFC chips the app can read and write, and the caveats on each.',
			},
		],
	},
	'description-is-a-sentence': {
		id: 'description-is-a-sentence',
		category: 'config',
		defaultSeverity: 'info',
		title: 'Write the description as a sentence.',
		consequence:
			'The description is printed to a reader deciding whether to open the page, so a list of keywords reads as a page that was filled in rather than written.',
		examples: [
			{ bad: 'nfc, tags, chips, ndef', good: 'Which NFC chips the app can read and write.' },
		],
	},

	// -------------------------------------------------------------------------
	// links
	// -------------------------------------------------------------------------

	'link-resolves': {
		id: 'link-resolves',
		category: 'links',
		defaultSeverity: 'error',
		title: 'Point every link at a page that exists.',
		consequence:
			'A link that does not resolve is dropped to plain text rather than published, so the words stay and the navigation quietly does not. Nothing on the rendered page shows that a link was ever there.',
		examples: [{ bad: '[the matrix](chip-suport.md)', good: '[the matrix](chip-support.md)' }],
	},
	'anchor-resolves': {
		id: 'anchor-resolves',
		category: 'links',
		defaultSeverity: 'error',
		title: 'Point every fragment link at a heading that exists.',
		consequence:
			'A fragment nothing answers loads the page at the top with no error, so the reader is left on a long page looking for a section that was renamed.',
		examples: [{ bad: '[the module graph](#modules)', good: '[the module graph](#module-graph)' }],
	},
	'snippet-resolves': {
		id: 'snippet-resolves',
		category: 'links',
		defaultSeverity: 'error',
		title: 'Transclude only snippets that exist in this locale.',
		consequence:
			'An include nothing answers leaves the page with the paragraph missing, and the missing paragraph is usually the safety note, because that is the content a snippet exists to keep identical everywhere.',
		examples: [{ bad: '::include[safety-notes]', good: '::include[safety-note]' }],
	},

	// -------------------------------------------------------------------------
	// nav
	// -------------------------------------------------------------------------

	'orphan-page': {
		id: 'orphan-page',
		category: 'nav',
		defaultSeverity: 'warning',
		title: 'Put every published page in the navigation, or mark it hidden on purpose.',
		consequence:
			'A page nothing links to is reachable only by search, so it is written, translated and published and then read by nobody. A page that really should be out of the sidebar says so in its front matter, which is the difference between a decision and an oversight.',
		examples: [
			{
				bad: 'A page under content/en/guide/ with no entry in nav.json.',
				good: 'The same page listed in the guide group, or marked hidden.',
			},
		],
	},
	'nav-duplicate': {
		id: 'nav-duplicate',
		category: 'nav',
		defaultSeverity: 'error',
		title: 'List each page once in the navigation.',
		consequence:
			'A slug in two groups gives the page two positions in the sidebar and two entries in the previous and next chain, and the reader who follows one of them arrives somewhere the other says they cannot be.',
		examples: [
			{
				bad: 'guide/first-tag in both the guide group and the reference group.',
				good: 'guide/first-tag in the guide group only.',
			},
		],
	},
	'nav-depth': {
		id: 'nav-depth',
		category: 'nav',
		defaultSeverity: 'error',
		title: 'Keep the navigation inside the depth the sidebar renders.',
		consequence:
			'The sidebar renders a fixed number of levels. A group nested deeper than that is in the file and not on the screen, so the pages under it are orphans that the orphan check cannot see.',
		examples: [
			{ bad: 'A group inside a group inside a group.', good: 'A group with pages under it.' },
		],
	},
	'slug-reserved': {
		id: 'slug-reserved',
		category: 'nav',
		defaultSeverity: 'error',
		title:
			'Do not use a slug the routing already owns, or an address another page or redirect has.',
		consequence:
			'The first segments reserved under a docs mount belong to the package: the version pin, the machine files, and names held for endpoints that are not built yet. A page there shares a name with an address the package serves or has kept for later, and a URL stops saying which of the two it means. A page and a section root at one path, such as guide.md beside guide/index.md in any two languages, are one address, because addresses carry no trailing slash; a consuming site mounting both declares one path twice, and hex-web refuses that route table when it loads, naming a route id rather than either file. A redirectFrom entry at an address a page or another redirect already has is the same collision: the manifest keeps a source that is only the same address and not the same slug, and hexdocs sync then refuses the site config in the web repository, a publish after the change that caused it.',
		examples: [
			{ bad: 'A page at the search slug.', good: 'A page at the searching-tags slug.' },
			{
				bad: 'content/ja/guide.md beside content/en/guide/index.md.',
				good: 'content/ja/guide/overview.md beside content/en/guide/index.md.',
			},
			{
				bad: 'redirectFrom: guide on a page, beside content/en/guide/index.md.',
				good: 'redirectFrom: guide-overview on a page, where no page is served at that address.',
			},
		],
	},

	// -------------------------------------------------------------------------
	// i18n
	// -------------------------------------------------------------------------

	'translation-missing': {
		id: 'translation-missing',
		category: 'i18n',
		defaultSeverity: 'warning',
		title: 'Translate every published page into every published locale.',
		consequence:
			'Under graceful parity the site serves the source text with a notice and no indexing, which is a reader in one of seven languages reading English. Under required parity the same state blocks the publish, which is what the mode is for.',
		examples: [
			{
				bad: 'content/en/guide/first-tag.md with no Japanese file.',
				good: 'content/ja/guide/first-tag.md alongside it.',
			},
		],
	},
	'translation-stale': {
		id: 'translation-stale',
		category: 'i18n',
		defaultSeverity: 'warning',
		title: 'Retranslate a page after its English source changes.',
		consequence:
			'A stale translation describes behaviour the app no longer has, and it carries no sign of that on the page. It is worse than a missing translation, which at least tells the reader what they are looking at.',
		examples: [
			{
				bad: 'The English page revised in March and the Spanish one last touched in January.',
				good: 'Both committed after the change.',
			},
		],
	},
	'translation-is-source-text': {
		id: 'translation-is-source-text',
		category: 'i18n',
		defaultSeverity: 'warning',
		title: 'Do not leave a scaffolded page carrying the English body.',
		consequence:
			'A scaffolded file is committed after the source, so every timestamp says it is current and the translation notice never appears. Nothing but this check and the translated flag can tell the reader they are looking at English on a page that claims to be their language.',
		examples: [
			{
				bad: 'A Spanish page whose body is the English text with a Spanish title.',
				good: 'The same page translated, or marked as not translated.',
			},
		],
	},
	'heading-set-matches-source': {
		id: 'heading-set-matches-source',
		category: 'i18n',
		// Lower than the defect deserves, and deliberately. `diagnostics.ts` describes this
		// as an error when the translation is current and a warning when it is already
		// stale, and a rule cannot express that split: severity is resolved from the
		// registry and the config outside the rule, so one id carries one default. The
		// lower of the two is the safe one, because the higher would deadlock a project
		// into retranslating every page before it could publish a typo fix. A project whose
		// translations are current raises it.
		defaultSeverity: 'warning',
		title: 'Keep the heading set identical across translations.',
		consequence:
			'Anchors are derived from headings, so a heading that exists in one language and not another breaks every inbound deep link into that page in that language, and nothing on the page reports a fragment that matched nothing.',
		examples: [
			{
				bad: 'The English page has five headings and the French one has four.',
				good: 'Both have the same five, translated.',
			},
		],
	},
	'glossary-term-translated': {
		id: 'glossary-term-translated',
		category: 'i18n',
		defaultSeverity: 'warning',
		title: 'Translate a glossary term exactly one way, and leave the untranslatable ones alone.',
		consequence:
			'Seven languages and one page written across several sessions is how the same object ends up with three words for it in one manual, and how a chip part number ends up translated and then unsearchable.',
		examples: [
			{
				bad: 'NDEF rendered as a localised acronym.',
				good: 'NDEF left as it is printed on the chip.',
			},
		],
	},
	'bidi-balance': {
		id: 'bidi-balance',
		category: 'i18n',
		defaultSeverity: 'error',
		title: 'Balance every bidirectional control character.',
		consequence:
			'An unclosed isolate does not affect one word. It reorders the rest of the paragraph and often the rest of the page, and the damage is invisible in a diff because the characters have no width.',
		examples: [
			{
				bad: 'An Arabic paragraph opening an isolate that nothing pops.',
				good: 'Every isolate closed where the Latin run ends.',
			},
		],
	},

	// -------------------------------------------------------------------------
	// house style
	// -------------------------------------------------------------------------

	'no-em-dash': {
		id: 'no-em-dash',
		category: 'house-style',
		defaultSeverity: 'error',
		title: 'Do not use em dashes in prose.',
		consequence:
			'The em dash is the single most reliable marker of copy nobody read back, and this is one of the estate house rules, stated as a hard rule rather than a preference. That is why a project may raise it and may not lower it.',
		examples: [
			{
				bad: `The session ends ${EM_DASH} the tag is left readable.`,
				good: 'The session ends, and the tag is left readable.',
			},
		],
	},
	'no-en-dash-prose': {
		id: 'no-en-dash-prose',
		category: 'house-style',
		defaultSeverity: 'error',
		title: 'Do not use en dashes as prose punctuation.',
		consequence:
			'It reads as an em dash to everyone but a typesetter, and it is the same house rule. Between digits it is correct and permitted, because rewriting a numeric range is not an improvement.',
		examples: [
			{
				bad: `Hold the tag still ${EN_DASH} the write takes two seconds.`,
				good: `The lock bits changed across the 2019${EN_DASH}2024 revisions.`,
			},
		],
	},
	'no-decorative-unicode': {
		id: 'no-decorative-unicode',
		category: 'house-style',
		defaultSeverity: 'error',
		title: 'Do not use arrows, bullets or emoji as punctuation.',
		consequence:
			'A screen reader announces the character by name in every one of the seven languages, and a search for the word the character was standing in for matches nothing. A glyph that is really data is recognised as a status node before this rule runs, so what it sees is decoration.',
		examples: [
			{
				bad: `On a successful connect the state is polling ${RIGHTWARDS_ARROW} connected.`,
				good: 'On a successful connect the state goes from polling to connected.',
			},
		],
	},
	'no-banned-phrase': {
		id: 'no-banned-phrase',
		category: 'house-style',
		defaultSeverity: 'error',
		title: 'Do not use a phrase from the house banned list.',
		consequence:
			'Each phrase on the list is one a reader has met a thousand times in generated copy, and one of them on a page is enough for the whole page to read as machine written. The list is a hard rule, which is why a project may add to it and may not remove from it.',
		examples: [
			{
				bad: 'Passing a payload between them is seamless.',
				good: 'Passing a payload between them needs no conversion.',
			},
		],
	},
	'no-filler-verb-stack': {
		id: 'no-filler-verb-stack',
		category: 'house-style',
		defaultSeverity: 'warning',
		title: 'Delete the filler in front of the verb.',
		consequence:
			'"Designed to" and its family describe an intention rather than a behaviour, which quietly excuses the case where the software does something else. The reader is holding the software, not the design.',
		examples: [
			{
				bad: 'The retry loop is designed to handle a tag that moves.',
				good: 'The retry loop handles a tag that moves.',
			},
		],
	},
	'no-hedging-stack': {
		id: 'no-hedging-stack',
		category: 'house-style',
		defaultSeverity: 'warning',
		title: 'Use one hedge, not two.',
		consequence:
			'Stacked hedges leave the reader unable to tell whether the thing happens, and a troubleshooting page that cannot say that has not helped anybody.',
		examples: [
			{
				bad: 'A thicker case may potentially block the antenna.',
				good: 'A case thicker than 3 mm blocks the antenna.',
			},
		],
	},
	'no-rhetorical-opener': {
		id: 'no-rhetorical-opener',
		category: 'house-style',
		defaultSeverity: 'warning',
		title: 'Do not ask a question you answer in the next sentence.',
		consequence:
			'The question costs the reader a line and tells them nothing, and in a heading it makes the table of contents a list of questions rather than a list of subjects. A page whose front matter says it is a set of questions is exempt, because there the question is the content.',
		examples: [
			{
				bad: 'Why does the read fail? The antenna sits at the top edge of the phone.',
				good: 'A read fails when the antenna is not over the tag.',
			},
		],
	},
	'no-triad': {
		id: 'no-triad',
		category: 'house-style',
		defaultSeverity: 'info',
		title: 'Do not stack three adjectives for rhythm.',
		consequence:
			'Three adjectives in a row is a cadence rather than a claim, and a reader can act on none of them. It defaults low because there is no part-of-speech tagger here and a list of three facts is not the same thing.',
		examples: [
			{
				bad: 'The reader is fast, simple and reliable.',
				good: 'The reader answers in 700 ms and needs no pairing.',
			},
		],
	},
	'no-symmetric-pairs': {
		id: 'no-symmetric-pairs',
		category: 'house-style',
		defaultSeverity: 'info',
		title: 'Vary sentence length deliberately.',
		consequence:
			'A run of sentences the same length is the strongest structural tell there is, and it is also the fuzziest thing this linter measures, which is why it is advice rather than a warning.',
		examples: [
			{
				bad: 'The reader opens a session and waits for a tag to come into range. The writer replaces the message and reports the free bytes left. The logger records the chip type and the time the scan finished.',
				good: 'The reader opens a session and waits. The writer replaces the whole message, reports the free bytes left, and hands the session back. Then the logger records it.',
			},
		],
	},
	'no-bolded-bullet-leadins': {
		id: 'no-bolded-bullet-leadins',
		category: 'house-style',
		defaultSeverity: 'warning',
		title: 'Do not open every bullet in a list with a bold phrase.',
		consequence:
			'Bold on every item is bold on none of them, and the pattern turns a list of sentences into a glossary the author did not mean to write.',
		examples: [
			{
				bad: '- **Fast:** it answers quickly.\n- **Safe:** it never rewrites.',
				good: '- It answers in 700 ms.\n- It never rewrites a locked tag.',
			},
		],
	},
	'australian-spelling': {
		id: 'australian-spelling',
		category: 'house-style',
		defaultSeverity: 'info',
		title: 'Use Australian English spelling.',
		consequence:
			'Mixed spelling inside one manual reads as pages written by different people at different times, which is exactly what it is. It defaults low because a project has technical terms this rule must be told about, and because it runs on the source locale only.',
		examples: [
			{
				bad: 'The Design package holds the color tokens.',
				good: 'The Design package holds the colour tokens.',
			},
		],
	},

	// -------------------------------------------------------------------------
	// brand
	// -------------------------------------------------------------------------

	'no-competitor-name': {
		id: 'no-competitor-name',
		category: 'brand',
		defaultSeverity: 'error',
		title: 'Do not name a competitor on a published page.',
		consequence:
			'The names come from the deny list, which lives outside the publishable root because it is the list of things that must not ship. A competitor named on a public page is a comparison the company has to stand behind, made by whoever wrote that sentence.',
		examples: [
			{
				bad: 'Contoso Tap keeps its codec inside the app target.',
				good: 'Some readers keep the codec inside the app target.',
			},
		],
	},
	'internal-leak': {
		id: 'internal-leak',
		category: 'brand',
		defaultSeverity: 'error',
		title: 'Do not publish anything the deny list patterns match.',
		consequence:
			'This is the rule that stands between an internal tree name, an export-compliance note or a device identifier and a public mirror. It is protected for the same reason the public sync script dies on any hit: a scan that examined nothing has cleared nothing.',
		examples: [
			{
				bad: 'Internal builds add station-pack-alpha to the profile set.',
				good: 'Internal builds add a separate profile set.',
			},
		],
	},

	// -------------------------------------------------------------------------
	// assets
	// -------------------------------------------------------------------------

	'alt-text-required': {
		id: 'alt-text-required',
		category: 'assets',
		defaultSeverity: 'error',
		title: 'Give every image alt text.',
		consequence:
			'An image with no alt text is announced as its file name, and on a procedure page the screenshot is often the step. There is no version of this that a reader using a screen reader can work around.',
		examples: [
			{
				bad: '![](../../../assets/scan-screen.png)',
				good: '![The Scan sheet waiting for a tag](../../../assets/scan-screen.png)',
			},
		],
	},
	'asset-colour-space': {
		id: 'asset-colour-space',
		category: 'assets',
		defaultSeverity: 'error',
		title: 'Publish assets in sRGB.',
		consequence:
			'A Display P3 screenshot published as if it were sRGB lands every colour short of where it should be, and the page looks flat on every display that does not know better. This is a refusal rather than a conversion, because a conversion here would have to run a tool whose output varies by build and the manifest has to be reproducible from the commit alone.',
		examples: [
			{
				bad: 'A screenshot straight off the device, tagged Display P3.',
				good: 'The same screenshot converted to sRGB before it was committed.',
			},
		],
	},
	'asset-size': {
		id: 'asset-size',
		category: 'assets',
		defaultSeverity: 'error',
		title: 'Keep every asset inside the project byte budget.',
		consequence:
			'Assets are copied into the consuming site public directory and served from its origin, so an oversized one is downloaded by every reader of the page and counted against the build it is copied through.',
		examples: [
			{
				bad: 'A 12 MB PNG of a phone screen.',
				good: 'The same screenshot at the size it renders.',
			},
		],
	},
	'asset-svg-unsafe': {
		id: 'asset-svg-unsafe',
		category: 'assets',
		defaultSeverity: 'error',
		title: 'Ship only inert SVG.',
		consequence:
			'An SVG is a document on the origin of the consuming site, not only an image source, so anything in one that runs or embeds a document runs against that origin. The check is an allowlist, because the denylist it replaced passed an XHTML iframe whose srcdoc ran script. That is why this rule is protected and why the allowlist in svg.ts is held at full coverage.',
		examples: [
			{
				bad: '<svg><script>fetch("/admin")</script></svg>',
				good: '<svg><path d="M7 8.5a6 6 0 0 1 0 7" /></svg>',
			},
		],
	},
	'figure-cutout-image': {
		id: 'figure-cutout-image',
		category: 'assets',
		defaultSeverity: 'error',
		title: 'Draw a cutout from a PNG with a transparent background.',
		consequence:
			"The text beside a cutout follows an outline the compiler reads from the image's transparent pixels. A file it cannot read one from has no outline to follow, so the cutout is compiled as a figure-end, wrapping its rectangle.",
		examples: [
			{
				bad: ':::cutout-end\n![A key fob](../../../assets/scan-screen.png)\n:::',
				good: ':::figure-end\n![A key fob](../../../assets/scan-screen.png)\n:::',
			},
		],
	},
} satisfies Record<LintRuleId, RuleDefinition>;

/**
 * The severity a rule runs at for one locale, after the project has had its say.
 *
 * A protected rule always resolves to `error`, whatever the config says. The schema
 * already refuses a config that lowers one, and this is the second half of the same
 * guarantee rather than a duplicate of it: a config that reached the runner without
 * going through the schema, from a hand-edited file, a test, or a future loader, must
 * not be able to switch off `internal-leak`. The guarantee is a property of the estate,
 * so it holds wherever the config came from.
 *
 * `RuleConfig.locales` narrows an override rather than the rule. An override that does
 * not name this locale leaves the rule at its default here, which is what lets a project
 * hold its English prose to a higher standard than a translation it has not reviewed.
 */
export function resolveSeverity(
	id: LintRuleId,
	lint: LintConfig | undefined,
	locale: Locale,
): Severity | 'off' {
	if (isProtectedRule(id)) return 'error';

	const fallback: Severity = RULE_DEFINITIONS[id].defaultSeverity;
	const setting = lint?.rules?.[id];
	if (setting === undefined) return fallback;
	if (typeof setting === 'string') return setting;

	const locales = setting.locales;
	if (locales !== undefined && locales.length > 0 && !locales.includes(locale)) return fallback;
	return setting.severity;
}

/**
 * What a structural check is for, and what it costs to leave.
 *
 * `RULE_DEFINITIONS` covers `LintRuleId` and nothing covered `CheckId`, so every
 * structural finding in the package carried the same canned sentence, `'The package
 * cannot do its job in this state.'` That sentence is true of all of them and useful
 * about none of them, and `diagnostics.ts` states the reason it matters: an agent that
 * has to ask why will instead guess, and a guess about a wiring failure is a second
 * broken edit.
 *
 * Pinned with `satisfies Record<CheckId, CheckDefinition>`, the same shape
 * `RULE_DEFINITIONS` uses, so a check id added to the contract without an entry here
 * fails the typecheck by name rather than producing findings with no consequence.
 *
 * `unit` is here rather than at each call site because it is the plural noun in the
 * `examined` column, and inventing one per call site is how two rows that count the same
 * thing end up counting it under different names. There is no `defaultSeverity`: a check
 * is not a rule, no project may configure one, and `severityFor` pins every id in this
 * table to `error`.
 */
export interface CheckDefinition {
	id: CheckId;
	category: FindingCategory;
	/** One line, imperative, the same voice as a rule's title. */
	title: string;
	/** What breaks if it is left. Copied onto every finding the check produces. */
	consequence: string;
	/** Plural noun for the `examined` column: "entries", "route declarations". */
	unit: string;
}

export const CHECK_DEFINITIONS = {
	// -------------------------------------------------------------------------
	// the consuming website's wiring
	// -------------------------------------------------------------------------

	'wiring-submodule': {
		id: 'wiring-submodule',
		category: 'wiring',
		title: 'Declare the docs package as a submodule.',
		consequence:
			'The package is consumed as TypeScript source through a tsconfig paths entry, so there is no install step that could fail loudly. On a fresh clone the only symptom is a module resolution error inside the build, naming a path rather than a missing submodule.',
		unit: 'submodule declarations',
	},
	'wiring-workspace-exclusion': {
		id: 'wiring-workspace-exclusion',
		category: 'wiring',
		title: 'Keep the submodule out of the pnpm workspace.',
		consequence:
			'A workspace glob enrols the submodule as a package, so `pnpm install` inside it installs the whole consuming monorepo and ignores the lockfile the toolchain is pinned to. The two existing submodules carry the same exclusion and say why in a comment.',
		unit: 'workspace entries',
	},
	'wiring-tsconfig-path': {
		id: 'wiring-tsconfig-path',
		category: 'wiring',
		title: 'Map every package entry point to its TypeScript source.',
		consequence:
			'Nothing in the consuming repository builds a dist/, so the package exports resolve to files that do not exist. The paths entry is also what `vite-tsconfig-paths` turns into a bundler alias, so without it the compiler and the bundler disagree about the same specifier and the failure arrives during a deploy.',
		unit: 'path entries',
	},
	'wiring-deploy-hash-dirs': {
		id: 'wiring-deploy-hash-dirs',
		category: 'wiring',
		title: 'List the submodule in the deploy hash directories.',
		consequence:
			'Change detection is hash based over project directories. A submodule that is not listed leaves the hash identical when the submodule changes, the deploy reports unchanged, and production keeps serving the old code.',
		unit: 'hashed directories',
	},
	'wiring-prebuild-hook': {
		id: 'wiring-prebuild-hook',
		category: 'wiring',
		title: 'Run the docs guard from a script that always runs.',
		consequence:
			'There is no CI on the consuming repositories, so a check that only runs when somebody types it is not a guard. The prebuild hook is the one thing that always runs, on the host, before the container build.',
		unit: 'build scripts',
	},
	'wiring-routes': {
		id: 'wiring-routes',
		category: 'wiring',
		title: "Declare the docs routes where the site's own route loader expects them.",
		consequence:
			'A table React Router refuses fails the build, a machine endpoint mounted under the language segment runs no parent loader so an invalid language answers 200, a docs page missing from either mount is the site 404, and a docs route that exports `headers` ships pages without the root policy, because React Router copies only Set-Cookie from a parent.',
		unit: 'route declarations',
	},
	'wiring-root-seo': {
		id: 'wiring-root-seo',
		category: 'wiring',
		title: 'Let root.tsx decide indexing for docs pages from the docs match.',
		consequence:
			'root.tsx writes the canonical and the alternates above the meta outlet, and a route can add tags but never remove them, so a root that does not ask docsSeoFromMatches ships every docs page noindex, or names fallback translations in its alternates. The row also refuses a site config that does not validate, because every route and sitemap entry for the mount is derived from it.',
		unit: 'docs paths',
	},
	'wiring-sitemap': {
		id: 'wiring-sitemap',
		category: 'wiring',
		title: 'Derive the sitemap entries from the registry.',
		consequence:
			'A hand-listed docs spread cannot know which pages are hidden. A hidden page stays published and indexable while staying out of the sidebar, out of prev and next, and out of the sitemap, and a hand-written list advertises it.',
		unit: 'sitemap sources',
	},
	'wiring-mcp': {
		id: 'wiring-mcp',
		category: 'wiring',
		title: 'Mount the docs MCP server and the bundled skills.',
		consequence:
			'Without it an agent in this repository has no way to read a page, check a tree or reach a skill, which is the whole agent-facing surface. It is the only route in a repository whose `.claude/` directory is gitignored by policy.',
		unit: 'server entries',
	},

	// -------------------------------------------------------------------------
	// the app repository's own wiring
	// -------------------------------------------------------------------------

	'wiring-allow-paths': {
		id: 'wiring-allow-paths',
		category: 'wiring',
		title: 'Name the publishable docs root in the public mirror allowlist, and nothing wider.',
		consequence:
			'The internal documentation tree is protected by absence from this list and by nothing else: the prune step matches four file names and would report nothing to prune. One entry widened from the publishable root to its parent copies export-compliance material and a device identifier into a public repository, and the sync then commits, tags and pushes.',
		unit: 'allowlist entries',
	},
	'wiring-forbidden-agent-files': {
		id: 'wiring-forbidden-agent-files',
		category: 'wiring',
		title: 'Keep agent guidance out of the publishable tree.',
		consequence:
			'The public mirror deletes these four names after copying and dies if it finds one it did not expect. Refusing them at compile time puts the message where somebody is looking, rather than in a tagged release that fails on a file nobody put there on purpose.',
		unit: 'source files',
	},

	// -------------------------------------------------------------------------
	// the shape of the publishable tree
	// -------------------------------------------------------------------------

	'source-layout': {
		id: 'source-layout',
		category: 'structure',
		title: 'Keep the publishable tree to the shape the compiler reads.',
		consequence:
			'A file outside a locale directory, or a non-markdown file under content/, is not compiled and not copied. Nothing is dropped from a page and nothing reports it, so the page simply lacks whatever the file was for.',
		unit: 'tree entries',
	},

	// -------------------------------------------------------------------------
	// bundles
	// -------------------------------------------------------------------------

	'bundle-ast-major': {
		id: 'bundle-ast-major',
		category: 'bundle',
		title: 'Read a bundle at an AST major this toolchain knows.',
		consequence:
			'Bundles at different AST majors sit beside each other legitimately, which is the whole reason the key namespace carries the major. A bundle from a newer toolchain is not malformed; it is one this runtime cannot render, and the next step is a submodule bump rather than a recompile.',
		unit: 'majors',
	},
	'bundle-missing-object': {
		id: 'bundle-missing-object',
		category: 'bundle',
		title: 'Store every object the manifest names, and no others.',
		consequence:
			'Every reader trusts the manifest rather than the objects, so a named object that is absent is a page that 404s from a link the site rendered. A stray object the manifest does not name is invisible from the page records, which is why the whole key set is compared rather than the page list.',
		unit: 'objects',
	},
	'bundle-digest-mismatch': {
		id: 'bundle-digest-mismatch',
		category: 'bundle',
		title: 'Store the bytes the manifest recorded.',
		consequence:
			'A bundle that does not match its own manifest is one a consumer mounts and reads wrong. Bundles are a product of a commit and nothing else, so the answer is always to recompile rather than to repair.',
		unit: 'objects',
	},
	'bundle-label-unknown-sha': {
		id: 'bundle-label-unknown-sha',
		category: 'bundle',
		title: 'Label only commits that have a bundle.',
		consequence:
			'A labelled commit with no bundle puts a version in the picker whose every page 404s. Labelling is the throttle that makes a docs change visible, so a label nothing backs is the one state the throttle cannot report on its own.',
		unit: 'version entries',
	},
	'bundle-shallow-clone': {
		id: 'bundle-shallow-clone',
		category: 'bundle',
		title: 'Compile from a full clone.',
		consequence:
			'Translation freshness is derived from commit dates. In a shallow clone every file carries the same date, so no source is ever newer than a translation and the whole corpus reads current, which is the wrong answer in the reassuring direction.',
		unit: 'repositories',
	},
	'bundle-file-undated': {
		id: 'bundle-file-undated',
		category: 'bundle',
		title: 'Commit every file the compiler reads.',
		consequence:
			'A file the git walk has no date for cannot be graded against its source, and the timestamp fields it would fill are required by the bundle schema. Without this the page compiles to a payload its own schema rejects, and the failure arrives downstream as a digest mismatch naming nothing.',
		unit: 'files',
	},

	// -------------------------------------------------------------------------
	// the MCP server
	// -------------------------------------------------------------------------

	'mcp-path-outside-project': {
		id: 'mcp-path-outside-project',
		category: 'config',
		title: 'Keep a tool call inside the project the server was started in.',
		consequence:
			'Over MCP a root and a site are chosen by the model rather than typed by a person. docs_verify_install and docs_doctor run the consuming site binary at node_modules/.bin/react-router, which loads that directory route config, and git, which runs whatever hooks and fsmonitor command the repository config names. Pointed outside the project, that is code a directory the model named decides, run from a tool a client may approve on its annotations.',
		unit: 'paths',
	},
} as const satisfies Record<CheckId, CheckDefinition>;
