import type { MachineStrings } from '../types.js';

/** Danish. */
export const da: MachineStrings = {
	locale: 'da',
	maker: 'Udvikler: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platforme: {platforms}',
	platformMinimum: '{platform} ({os} eller nyere)',
	listSeparator: ', ',
	price: 'Pris: {model}',
	priceList: 'Pris: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'udgivet',
	statusNearRelease: 'udkommer snart og kan endnu ikke hentes',
	statusInDevelopment: 'under udvikling og endnu ikke tilgængelig',
	productPage: 'Produktside: {url}',
	privacyPolicy: 'Privatlivspolitik: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licens: {name}, {url}',
	documentation: {
		one: 'Dokumentation: version {version}, opdateret {date}, {count} side',
		other: 'Dokumentation: version {version}, opdateret {date}, {count} sider',
	},
	fullTextName: 'Fuldtekst',
	fullTextNote: 'Alle sider i denne dokumentation samlet i én fil i læserækkefølge.',
	mcpName: 'MCP-server',
	mcpNote:
		'En AI-agent kan søge og læse i denne dokumentation via MCP Streamable HTTP uden at logge ind.',
	searchName: 'Søgning',
	searchNote: 'Den samme søgning i JSON-format. Skriv søgeordene efter q=.',
	licenceNote: 'Den licens, som denne dokumentation er udgivet under.',
	fullTitle: 'Dokumentation til {product} i fuldtekst',
	fullIntro:
		'Alle sider i dokumentationen til {product} samlet i én fil i læserækkefølge. Hver side begynder med en blok mellem to linjer med hver tre bindestreger. Blokken angiver sidens titel, beskrivelse, webadresse, Markdown-adresse og datoen for den seneste opdatering.',
	fullDocumentation: {
		one: 'Dokumentation: version {version}, genereret fra commit {commit} dateret {date}, {count} side',
		other:
			'Dokumentation: version {version}, genereret fra commit {commit} dateret {date}, {count} sider',
	},
	fullLanguage: 'Sprog: {languages}',
	fullIndex: 'Indeks: {url}',
};
