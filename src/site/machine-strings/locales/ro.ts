import type { MachineStrings } from '../types.js';

/** Romanian. */
export const ro: MachineStrings = {
	locale: 'ro',
	maker: 'Dezvoltator: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platforme: {platforms}',
	platformMinimum: '{platform} ({os} sau o versiune ulterioară)',
	listSeparator: ', ',
	price: 'Preț: {model}',
	priceList: 'Preț: {model}. {prices}',
	status: 'Stare: {status}',
	statusReleased: 'lansată',
	statusNearRelease: 'aproape de lansare, încă indisponibilă pentru descărcare',
	statusInDevelopment: 'în curs de dezvoltare, încă indisponibilă',
	productPage: 'Pagina produsului: {url}',
	privacyPolicy: 'Politica de confidențialitate: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licență: {name}, {url}',
	documentation: {
		one: 'Documentație: versiunea {version}, actualizată pe {date}, {count} pagină',
		few: 'Documentație: versiunea {version}, actualizată pe {date}, {count} pagini',
		other: 'Documentație: versiunea {version}, actualizată pe {date}, {count} de pagini',
	},
	fullTextName: 'Text integral',
	fullTextNote:
		'Toate paginile din această documentație, într-un singur fișier, în ordinea de citire.',
	mcpName: 'Server MCP',
	mcpNote:
		'Un agent de IA poate căuta în această documentație și o poate citi prin MCP Streamable HTTP, fără conectare la un cont.',
	searchName: 'Căutare',
	searchNote: 'Aceeași căutare, în format JSON. Adăugați după q= cuvintele pe care le căutați.',
	licenceNote: 'Licența sub care este publicată această documentație.',
	fullTitle: 'Documentația aplicației {product}, text integral',
	fullIntro:
		'Toate paginile din documentația aplicației {product}, într-un singur fișier, în ordinea de citire. Fiecare pagină începe cu un bloc cuprins între două rânduri de câte trei cratime. Blocul indică titlul și descrierea paginii, adresa web, adresa versiunii Markdown și data ultimei actualizări.',
	fullDocumentation: {
		one: 'Documentație: versiunea {version}, generată pe baza commitului {commit} din {date}, {count} pagină',
		few: 'Documentație: versiunea {version}, generată pe baza commitului {commit} din {date}, {count} pagini',
		other:
			'Documentație: versiunea {version}, generată pe baza commitului {commit} din {date}, {count} de pagini',
	},
	fullLanguage: 'Limbă: {languages}',
	fullIndex: 'Index: {url}',
};
