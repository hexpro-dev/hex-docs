import type { MachineStrings } from '../types.js';

/** Dutch. */
export const nl: MachineStrings = {
	locale: 'nl',
	maker: 'Ontwikkelaar: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platformen: {platforms}',
	platformMinimum: '{platform} ({os} of nieuwer)',
	listSeparator: ', ',
	price: 'Prijs: {model}',
	priceList: 'Prijs: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'uitgebracht',
	statusNearRelease: 'verschijnt binnenkort en is nog niet te downloaden',
	statusInDevelopment: 'in ontwikkeling en nog niet beschikbaar',
	productPage: 'Productpagina: {url}',
	privacyPolicy: 'Privacyverklaring: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licentie: {name}, {url}',
	documentation: {
		one: 'Documentatie: versie {version}, bijgewerkt op {date}, {count} pagina',
		other: 'Documentatie: versie {version}, bijgewerkt op {date}, {count} pagina’s',
	},
	fullTextName: 'Volledige tekst',
	fullTextNote: 'Alle pagina’s van deze documentatie in één bestand, in leesvolgorde.',
	mcpName: 'MCP-server',
	mcpNote:
		'Een AI-agent kan deze documentatie via MCP Streamable HTTP doorzoeken en lezen, zonder in te loggen.',
	searchName: 'Zoeken',
	searchNote: 'Dezelfde zoekfunctie, in JSON-formaat. Zet de zoekwoorden achter q=.',
	licenceNote: 'De licentie waaronder deze documentatie is gepubliceerd.',
	fullTitle: 'Documentatie van {product}, volledige tekst',
	fullIntro:
		'Alle pagina’s van de documentatie van {product} in één bestand, in leesvolgorde. Elke pagina begint met een blok tussen twee regels van elk drie koppeltekens. Het blok vermeldt de titel, de beschrijving, het webadres, het Markdown-adres en de datum waarop de pagina voor het laatst is bijgewerkt.',
	fullDocumentation: {
		one: 'Documentatie: versie {version}, gegenereerd uit commit {commit} van {date}, {count} pagina',
		other:
			'Documentatie: versie {version}, gegenereerd uit commit {commit} van {date}, {count} pagina’s',
	},
	fullLanguage: 'Taal: {languages}',
	fullIndex: 'Index: {url}',
};
