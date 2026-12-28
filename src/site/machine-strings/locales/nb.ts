import type { MachineStrings } from '../types.js';

/** Norwegian Bokmål. */
export const nb: MachineStrings = {
	locale: 'nb',
	maker: 'Utvikler: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Plattformer: {platforms}',
	platformMinimum: '{platform} ({os} eller nyere)',
	listSeparator: ', ',
	price: 'Pris: {model}',
	priceList: 'Pris: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'utgitt',
	statusNearRelease: 'utgis snart og kan ennå ikke lastes ned',
	statusInDevelopment: 'under utvikling og ennå ikke tilgjengelig',
	productPage: 'Produktside: {url}',
	privacyPolicy: 'Personvernerklæring: {url}',
	appStore: 'App Store: {url}',
	licence: 'Lisens: {name}, {url}',
	documentation: {
		one: 'Dokumentasjon: versjon {version}, oppdatert {date}, {count} side',
		other: 'Dokumentasjon: versjon {version}, oppdatert {date}, {count} sider',
	},
	fullTextName: 'Fulltekst',
	fullTextNote: 'Alle sidene i denne dokumentasjonen samlet i én fil, i leserekkefølge.',
	mcpName: 'MCP-server',
	mcpNote:
		'En KI-agent kan søke i denne dokumentasjonen og lese den via MCP Streamable HTTP, uten pålogging.',
	searchName: 'Søk',
	searchNote: 'Det samme søket i JSON-format. Skriv søkeordene etter q=.',
	licenceNote: 'Lisensen som denne dokumentasjonen er publisert under.',
	fullTitle: 'Dokumentasjon for {product} i fulltekst',
	fullIntro:
		'Alle sidene i dokumentasjonen for {product} samlet i én fil, i leserekkefølge. Hver side begynner med en blokk mellom to linjer med tre bindestreker. Blokken oppgir tittel, beskrivelse, nettadresse, Markdown-adresse og datoen da siden sist ble oppdatert.',
	fullDocumentation: {
		one: 'Dokumentasjon: versjon {version}, generert fra commit {commit} datert {date}, {count} side',
		other:
			'Dokumentasjon: versjon {version}, generert fra commit {commit} datert {date}, {count} sider',
	},
	fullLanguage: 'Språk: {languages}',
	fullIndex: 'Indeks: {url}',
};
