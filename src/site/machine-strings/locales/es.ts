import type { MachineStrings } from '../types.js';

/** Spanish. */
export const es: MachineStrings = {
	locale: 'es',
	maker: 'Desarrollador: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Plataformas: {platforms}',
	platformMinimum: '{platform} ({os} o posterior)',
	listSeparator: ', ',
	price: 'Precio: {model}',
	priceList: 'Precio: {model}. {prices}',
	status: 'Estado: {status}',
	statusReleased: 'publicada',
	statusNearRelease: 'a punto de publicarse y aún no disponible para descargar',
	statusInDevelopment: 'en desarrollo y aún no disponible',
	productPage: 'Página del producto: {url}',
	privacyPolicy: 'Política de privacidad: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licencia: {name}, {url}',
	documentation: {
		one: 'Documentación: versión {version}, actualizada el {date}, {count} página',
		other: 'Documentación: versión {version}, actualizada el {date}, {count} páginas',
	},
	fullTextName: 'Texto completo',
	fullTextNote: 'Todas las páginas de esta documentación en un solo archivo, en orden de lectura.',
	mcpName: 'Servidor MCP',
	mcpNote:
		'Permite buscar en esta documentación y leerla desde un agente de IA, mediante MCP Streamable HTTP, sin iniciar sesión.',
	searchName: 'Búsqueda',
	searchNote:
		'La misma búsqueda en formato JSON. Pon las palabras que quieras buscar después de q=.',
	licenceNote: 'La licencia con la que se publica esta documentación.',
	fullTitle: 'Documentación de {product}, texto completo',
	fullIntro:
		'Todas las páginas de la documentación de {product} en un solo archivo, en orden de lectura. Cada página empieza con un bloque, entre dos líneas de tres guiones, que indica su título, descripción, dirección web, dirección de la versión en Markdown y fecha de última actualización.',
	fullDocumentation: {
		one: 'Documentación: versión {version}, generada a partir del commit {commit} del {date}, {count} página',
		other:
			'Documentación: versión {version}, generada a partir del commit {commit} del {date}, {count} páginas',
	},
	fullLanguage: 'Idioma: {languages}',
	fullIndex: 'Índice: {url}',
};
