import type { MachineStrings } from '../types.js';

/** German. */
export const de: MachineStrings = {
	locale: 'de',
	maker: 'Anbieter: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Plattformen: {platforms}',
	platformMinimum: '{platform} ({os} oder neuer)',
	listSeparator: ', ',
	price: 'Preis: {model}',
	priceList: 'Preis: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'veröffentlicht',
	statusNearRelease: 'kurz vor der Veröffentlichung und noch nicht zum Herunterladen verfügbar',
	statusInDevelopment: 'in Entwicklung und noch nicht verfügbar',
	productPage: 'Produktseite: {url}',
	privacyPolicy: 'Datenschutzerklärung: {url}',
	appStore: 'App Store: {url}',
	licence: 'Lizenz: {name}, {url}',
	documentation: {
		one: 'Dokumentation: Version {version}, aktualisiert am {date}, {count} Seite',
		other: 'Dokumentation: Version {version}, aktualisiert am {date}, {count} Seiten',
	},
	fullTextName: 'Volltext',
	fullTextNote: 'Alle Seiten dieser Dokumentation in einer einzigen Datei, in Lesereihenfolge.',
	mcpName: 'MCP-Server',
	mcpNote:
		'Ein KI-Agent kann diese Dokumentation über MCP Streamable HTTP ohne Anmeldung durchsuchen und lesen.',
	searchName: 'Suche',
	searchNote: 'Dieselbe Suche als JSON. Gib die Suchbegriffe hinter q= an.',
	licenceNote: 'Die Lizenz, unter der diese Dokumentation veröffentlicht ist.',
	fullTitle: 'Dokumentation von {product} im Volltext',
	fullIntro:
		'Alle Seiten der Dokumentation von {product} in einer einzigen Datei, in Lesereihenfolge. Jede Seite beginnt mit einem Block zwischen zwei Zeilen aus je drei Bindestrichen. Der Block nennt Titel, Beschreibung, Webadresse und Markdown-Adresse der Seite sowie das Datum ihrer letzten Aktualisierung.',
	fullDocumentation: {
		one: 'Dokumentation: Version {version}, erzeugt aus dem Commit {commit} vom {date}, {count} Seite',
		other:
			'Dokumentation: Version {version}, erzeugt aus dem Commit {commit} vom {date}, {count} Seiten',
	},
	fullLanguage: 'Sprache: {languages}',
	fullIndex: 'Index: {url}',
};
