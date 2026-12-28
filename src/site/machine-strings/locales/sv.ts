import type { MachineStrings } from '../types.js';

/** Swedish. */
export const sv: MachineStrings = {
	locale: 'sv',
	maker: 'Utvecklare: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Plattformar: {platforms}',
	platformMinimum: '{platform} ({os} eller senare)',
	listSeparator: ', ',
	price: 'Pris: {model}',
	priceList: 'Pris: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'släppt',
	statusNearRelease: 'släpps snart och finns ännu inte att hämta',
	statusInDevelopment: 'under utveckling och finns ännu inte att tillgå',
	productPage: 'Produktsida: {url}',
	privacyPolicy: 'Integritetspolicy: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licens: {name}, {url}',
	documentation: {
		one: 'Dokumentation: version {version}, uppdaterad {date}, {count} sida',
		other: 'Dokumentation: version {version}, uppdaterad {date}, {count} sidor',
	},
	fullTextName: 'Fulltext',
	fullTextNote: 'Alla sidor i den här dokumentationen, samlade i en fil i läsordning.',
	mcpName: 'MCP-server',
	mcpNote:
		'En AI-agent kan söka i och läsa den här dokumentationen via MCP Streamable HTTP, utan inloggning.',
	searchName: 'Sökning',
	searchNote: 'Samma sökning i JSON-format. Skriv sökorden efter q=.',
	licenceNote: 'Licensen som den här dokumentationen är publicerad under.',
	fullTitle: 'Dokumentationen för {product} i fulltext',
	fullIntro:
		'Alla sidor i dokumentationen för {product}, samlade i en fil i läsordning. Varje sida börjar med ett block mellan två rader med vardera tre bindestreck. Blocket anger sidans titel, beskrivning, webbadress och Markdown-adress samt datumet då sidan senast uppdaterades.',
	fullDocumentation: {
		one: 'Dokumentation: version {version}, genererad från commit {commit} daterad {date}, {count} sida',
		other:
			'Dokumentation: version {version}, genererad från commit {commit} daterad {date}, {count} sidor',
	},
	fullLanguage: 'Språk: {languages}',
	fullIndex: 'Index: {url}',
};
