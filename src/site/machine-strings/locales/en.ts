import type { MachineStrings } from '../types.js';

/**
 * English: the text these lines had when they were literals, byte for byte, except that a bundle
 * of one page now says `1 page` where the literal said `1 pages`.
 */
export const en: MachineStrings = {
	locale: 'en',
	maker: 'Maker: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platforms: {platforms}',
	platformMinimum: '{platform} ({os} or later)',
	listSeparator: ', ',
	price: 'Price: {model}',
	priceList: 'Price: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'Released',
	statusNearRelease: 'Near release, and not yet available to download',
	statusInDevelopment: 'In development, and not yet available',
	productPage: 'Product page: {url}',
	privacyPolicy: 'Privacy policy: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licence: {name}, {url}',
	documentation: {
		one: 'Documentation: version {version}, updated {date}, {count} page',
		other: 'Documentation: version {version}, updated {date}, {count} pages',
	},
	fullTextName: 'Full text',
	fullTextNote: 'Every page of this documentation in one file, in reading order.',
	mcpName: 'MCP server',
	mcpNote:
		'Search and read this documentation from an AI agent, over MCP Streamable HTTP, with no sign-in.',
	searchName: 'Search',
	searchNote: 'The same search as JSON. Put the words to look for after q=.',
	licenceNote: 'The licence this documentation is published under.',
	fullTitle: '{product} documentation, full text',
	fullIntro:
		'Every page of the {product} documentation in one file, in reading order. Each page starts with a block between two lines of three hyphens giving its title, description, web address, Markdown address and the date it was last updated.',
	fullDocumentation: {
		one: 'Documentation: version {version}, generated from commit {commit} of {date}, {count} page',
		other:
			'Documentation: version {version}, generated from commit {commit} of {date}, {count} pages',
	},
	fullLanguage: 'Language: {languages}',
	fullIndex: 'Index: {url}',
};
