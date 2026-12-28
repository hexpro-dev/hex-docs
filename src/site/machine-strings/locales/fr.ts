import type { MachineStrings } from '../types.js';

/** French. */
export const fr: MachineStrings = {
	locale: 'fr',
	maker: 'Éditeur\u00a0: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Plateformes\u00a0: {platforms}',
	platformMinimum: '{platform} ({os} ou version ultérieure)',
	listSeparator: ', ',
	price: 'Prix\u00a0: {model}',
	priceList: 'Prix\u00a0: {model}. {prices}',
	status: 'Statut\u00a0: {status}',
	statusReleased: 'disponible',
	statusNearRelease: 'sortie prochaine, pas encore disponible au téléchargement',
	statusInDevelopment: 'en développement, pas encore disponible',
	productPage: 'Page du produit\u00a0: {url}',
	privacyPolicy: 'Politique de confidentialité\u00a0: {url}',
	appStore: 'App Store\u00a0: {url}',
	licence: 'Licence\u00a0: {name}, {url}',
	documentation: {
		one: 'Documentation\u00a0: version {version}, mise à jour le {date}, {count} page',
		other: 'Documentation\u00a0: version {version}, mise à jour le {date}, {count} pages',
	},
	fullTextName: 'Texte intégral',
	fullTextNote:
		"Toutes les pages de cette documentation en un seul fichier, dans l'ordre de lecture.",
	mcpName: 'Serveur MCP',
	mcpNote:
		"Rechercher dans cette documentation et la lire depuis un agent d'IA, via MCP Streamable HTTP, sans connexion à un compte.",
	searchName: 'Recherche',
	searchNote: 'La même recherche, au format JSON. Placez les mots à rechercher après q=.',
	licenceNote: 'La licence sous laquelle cette documentation est publiée.',
	fullTitle: 'Documentation {product}, texte intégral',
	fullIntro:
		"Toutes les pages de la documentation {product} en un seul fichier, dans l'ordre de lecture. Chaque page commence par un bloc délimité par deux lignes de trois traits d'union, qui donne le titre de la page, sa description, son adresse web, son adresse Markdown et la date de sa dernière mise à jour.",
	fullDocumentation: {
		one: 'Documentation\u00a0: version {version}, générée à partir du commit {commit} du {date}, {count} page',
		other:
			'Documentation\u00a0: version {version}, générée à partir du commit {commit} du {date}, {count} pages',
	},
	fullLanguage: 'Langue\u00a0: {languages}',
	fullIndex: 'Index\u00a0: {url}',
};
