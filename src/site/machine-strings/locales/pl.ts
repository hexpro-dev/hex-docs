import type { MachineStrings } from '../types.js';

/** Polish. */
export const pl: MachineStrings = {
	locale: 'pl',
	maker: 'Twórca: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platformy: {platforms}',
	platformMinimum: '{platform} ({os} lub nowszy)',
	listSeparator: ', ',
	price: 'Cena: {model}',
	priceList: 'Cena: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'wydana',
	statusNearRelease: 'tuż przed wydaniem, jeszcze niedostępna do pobrania',
	statusInDevelopment: 'w trakcie tworzenia, jeszcze niedostępna',
	productPage: 'Strona produktu: {url}',
	privacyPolicy: 'Polityka prywatności: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licencja: {name}, {url}',
	documentation: {
		one: 'Dokumentacja: wersja {version}, zaktualizowana {date}, {count} strona',
		few: 'Dokumentacja: wersja {version}, zaktualizowana {date}, {count} strony',
		many: 'Dokumentacja: wersja {version}, zaktualizowana {date}, {count} stron',
		other: 'Dokumentacja: wersja {version}, zaktualizowana {date}, {count} strony',
	},
	fullTextName: 'Pełny tekst',
	fullTextNote: 'Wszystkie strony tej dokumentacji w jednym pliku, w kolejności czytania.',
	mcpName: 'Serwer MCP',
	mcpNote:
		'Agent AI może przeszukiwać i czytać tę dokumentację przez MCP Streamable HTTP, bez logowania.',
	searchName: 'Wyszukiwanie',
	searchNote: 'To samo wyszukiwanie w formacie JSON. Dopisz szukane słowa po q=.',
	licenceNote: 'Licencja, na której opublikowano tę dokumentację.',
	fullTitle: 'Pełny tekst dokumentacji {product}',
	fullIntro:
		'Wszystkie strony dokumentacji {product} w jednym pliku, w kolejności czytania. Każda strona zaczyna się od bloku umieszczonego między dwoma wierszami złożonymi z trzech łączników. Blok zawiera tytuł strony, jej opis, adres internetowy, adres wersji Markdown i datę ostatniej aktualizacji.',
	fullDocumentation: {
		one: 'Dokumentacja: wersja {version}, wygenerowana na podstawie commita {commit} z {date}, {count} strona',
		few: 'Dokumentacja: wersja {version}, wygenerowana na podstawie commita {commit} z {date}, {count} strony',
		many: 'Dokumentacja: wersja {version}, wygenerowana na podstawie commita {commit} z {date}, {count} stron',
		other:
			'Dokumentacja: wersja {version}, wygenerowana na podstawie commita {commit} z {date}, {count} strony',
	},
	fullLanguage: 'Język: {languages}',
	fullIndex: 'Indeks: {url}',
};
