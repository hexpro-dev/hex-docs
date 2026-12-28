import type { MachineStrings } from '../types.js';

/** Czech. */
export const cs: MachineStrings = {
	locale: 'cs',
	maker: 'Vývojář: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platformy: {platforms}',
	platformMinimum: '{platform} ({os} nebo novější)',
	listSeparator: ', ',
	price: 'Cena: {model}',
	priceList: 'Cena: {model}. {prices}',
	status: 'Stav: {status}',
	statusReleased: 'vydáno',
	statusNearRelease: 'těsně před vydáním, zatím není k\u00a0dispozici ke stažení',
	statusInDevelopment: 've vývoji, zatím není k\u00a0dispozici',
	productPage: 'Stránka produktu: {url}',
	privacyPolicy: 'Zásady ochrany osobních údajů: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licence: {name}, {url}',
	documentation: {
		one: 'Dokumentace: verze {version}, aktualizována {date}, {count} stránka',
		few: 'Dokumentace: verze {version}, aktualizována {date}, {count} stránky',
		other: 'Dokumentace: verze {version}, aktualizována {date}, {count} stránek',
	},
	fullTextName: 'Celý text',
	fullTextNote: 'Všechny stránky této dokumentace v\u00a0jednom souboru, v\u00a0pořadí čtení.',
	mcpName: 'MCP server',
	mcpNote:
		'AI agent může tuto dokumentaci prohledávat a\u00a0číst přes MCP Streamable HTTP, přihlášení není potřeba.',
	searchName: 'Vyhledávání',
	searchNote: 'Stejné vyhledávání ve formátu JSON. Hledaná slova připojte za q=.',
	licenceNote: 'Licence, pod kterou je tato dokumentace zveřejněna.',
	fullTitle: 'Dokumentace aplikace {product}, celý text',
	fullIntro:
		'Všechny stránky dokumentace aplikace {product} v\u00a0jednom souboru, v\u00a0pořadí čtení. Každá stránka začíná blokem mezi dvěma řádky ze tří spojovníků. Blok uvádí název stránky, její popis, webovou adresu, adresu verze ve formátu Markdown a\u00a0datum poslední aktualizace.',
	fullDocumentation: {
		one: 'Dokumentace: verze {version}, vygenerována z\u00a0commitu {commit} ze dne {date}, {count} stránka',
		few: 'Dokumentace: verze {version}, vygenerována z\u00a0commitu {commit} ze dne {date}, {count} stránky',
		other:
			'Dokumentace: verze {version}, vygenerována z\u00a0commitu {commit} ze dne {date}, {count} stránek',
	},
	fullLanguage: 'Jazyk: {languages}',
	fullIndex: 'Index: {url}',
};
