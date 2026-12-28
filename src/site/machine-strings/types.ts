/**
 * The words of the machine text, for one language.
 *
 * `llms.txt` and `llms-full.txt` are served at every language's address, and their page list
 * has always been in that language, from the pages themselves. The lines around it were
 * written here as English literals: the facts block's labels, the status, the documentation
 * line, the `Optional` notes and the full text's preamble. A Chinese address served a Chinese
 * page list under an English header. These are those lines.
 *
 * Every entry is a whole line, or a whole phrase that stands inside one, with its values as
 * `{tokens}`. A label with a colon and the value glued on after it would fix the order and the
 * punctuation for every language at once, and they differ: French puts a space before the
 * colon, Chinese and Japanese write full-width forms, and where "or later" goes depends on the
 * language's word order. The leading `- ` of a list line and the `## Optional` heading are not
 * here, because they are structure: llmstxt.org gives that heading, spelled exactly so, a
 * meaning an agent relies on.
 *
 * Server only. The page shell sends `ShellStrings` to every reader's browser, and none of this
 * is for a reader's browser, so it is a table of its own that only `site/machine.ts` reads.
 * `test/site/machine-strings.test.ts` checks that nothing the renderer imports reaches it.
 */

import type { Locale } from '../../contracts/locales.js';
import type { PluralForms } from '../../ui/plural.js';

export interface MachineStrings {
	locale: Locale;
	/** `Maker: {maker}, {url}`. `{maker}` is the publisher's name, or `makerLegalName`. */
	maker: string;
	/** `{name} ({legalName})`: the publisher and the company behind it. */
	makerLegalName: string;
	/** `Platforms: {platforms}`, the platforms joined by `listSeparator`. */
	platforms: string;
	/** `{platform} ({os} or later)`, for a platform with a minimum system. */
	platformMinimum: string;
	/** What joins the items of a list inside a line: `, `. */
	listSeparator: string;
	/** `Price: {model}`. `{model}` is the host's sentence, already in this language. */
	price: string;
	/** `Price: {model}. {prices}`, the prices joined by `listSeparator`. */
	priceList: string;
	/** `Status: {status}`. */
	status: string;
	statusReleased: string;
	statusNearRelease: string;
	statusInDevelopment: string;
	/** `Product page: {url}`. */
	productPage: string;
	/** `Privacy policy: {url}`. */
	privacyPolicy: string;
	/** `App Store: {url}`. */
	appStore: string;
	/** `Licence: {name}, {url}`. */
	licence: string;
	/** `Documentation: version {version}, updated {date}, {count} pages`. */
	documentation: PluralForms;
	/** The name of the link to the full text, in `Optional`. */
	fullTextName: string;
	fullTextNote: string;
	/** The name of the link to the MCP endpoint, in `Optional`. */
	mcpName: string;
	mcpNote: string;
	/** The name of the link to the JSON search, in `Optional`. */
	searchName: string;
	/** Says to put the search words after `q=`, which stays as it is. */
	searchNote: string;
	/** The note after the licence's own name, in `Optional`. */
	licenceNote: string;
	/** `{product} documentation, full text`: the H1 of `llms-full.txt`. */
	fullTitle: string;
	/** The paragraph under that H1 that says what the file is and how a page starts. */
	fullIntro: string;
	/** `Documentation: version {version}, generated from commit {commit} of {date}, {count} pages`. */
	fullDocumentation: PluralForms;
	/** `Language: {languages}`, the language codes joined by `listSeparator`. */
	fullLanguage: string;
	/** `Index: {url}`: the address of this language's `llms.txt`. */
	fullIndex: string;
}
