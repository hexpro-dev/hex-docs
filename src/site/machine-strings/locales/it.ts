import type { MachineStrings } from '../types.js';

/** Italian. */
export const it: MachineStrings = {
	locale: 'it',
	maker: 'Sviluppatore: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Piattaforme: {platforms}',
	platformMinimum: '{platform} ({os} o versioni successive)',
	listSeparator: ', ',
	price: 'Prezzo: {model}',
	priceList: 'Prezzo: {model}. {prices}',
	status: 'Stato: {status}',
	statusReleased: 'disponibile',
	statusNearRelease: 'di prossima uscita e non ancora scaricabile',
	statusInDevelopment: 'in sviluppo e non ancora disponibile',
	productPage: 'Pagina del prodotto: {url}',
	privacyPolicy: 'Informativa sulla privacy: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licenza: {name}, {url}',
	documentation: {
		one: 'Documentazione: versione {version}, aggiornata il {date}, {count} pagina',
		other: 'Documentazione: versione {version}, aggiornata il {date}, {count} pagine',
	},
	fullTextName: 'Testo completo',
	fullTextNote: 'Tutte le pagine di questa documentazione in un unico file, in ordine di lettura.',
	mcpName: 'Server MCP',
	mcpNote:
		'Consente di cercare e leggere questa documentazione da un agente di IA, tramite MCP Streamable HTTP, senza eseguire l’accesso.',
	searchName: 'Ricerca',
	searchNote: 'La stessa ricerca in formato JSON. Inserisci le parole da cercare dopo q=.',
	licenceNote: 'La licenza con cui è pubblicata questa documentazione.',
	fullTitle: 'Documentazione di {product}, testo completo',
	fullIntro:
		'Tutte le pagine della documentazione di {product} in un unico file, in ordine di lettura. Ogni pagina inizia con un blocco racchiuso tra due righe di tre trattini, che ne indica il titolo, la descrizione, l’indirizzo web, l’indirizzo della versione Markdown e la data dell’ultimo aggiornamento.',
	fullDocumentation: {
		one: 'Documentazione: versione {version}, generata dal commit {commit} del {date}, {count} pagina',
		other:
			'Documentazione: versione {version}, generata dal commit {commit} del {date}, {count} pagine',
	},
	fullLanguage: 'Lingua: {languages}',
	fullIndex: 'Indice: {url}',
};
