import type { MachineStrings } from '../types.js';

/** Malay. */
export const ms: MachineStrings = {
	locale: 'ms',
	maker: 'Pembangun: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platform: {platforms}',
	platformMinimum: '{platform} ({os} atau lebih baharu)',
	listSeparator: ', ',
	price: 'Harga: {model}',
	priceList: 'Harga: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'dilancarkan',
	statusNearRelease: 'hampir dilancarkan dan belum tersedia untuk dimuat turun',
	statusInDevelopment: 'dalam pembangunan dan belum tersedia',
	productPage: 'Halaman produk: {url}',
	privacyPolicy: 'Dasar Privasi: {url}',
	appStore: 'App Store: {url}',
	licence: 'Lesen: {name}, {url}',
	documentation: {
		other: 'Dokumentasi: versi {version}, dikemas kini pada {date}, {count} halaman',
	},
	fullTextName: 'Teks penuh',
	fullTextNote: 'Semua halaman dokumentasi ini dalam satu fail, mengikut urutan bacaan.',
	mcpName: 'Pelayan MCP',
	mcpNote:
		'Ejen AI boleh mencari dalam dokumentasi ini dan membacanya melalui MCP Streamable HTTP, tanpa perlu log masuk.',
	searchName: 'Carian',
	searchNote:
		'Carian yang sama dalam format JSON. Letakkan perkataan yang hendak dicari selepas q=.',
	licenceNote: 'Dokumentasi ini diterbitkan di bawah lesen ini.',
	fullTitle: 'Dokumentasi {product}, teks penuh',
	fullIntro:
		'Semua halaman dokumentasi {product} dalam satu fail, mengikut urutan bacaan. Setiap halaman bermula dengan satu blok di antara dua baris yang masing-masing mengandungi tiga tanda sempang. Blok itu menyatakan tajuk, penerangan, alamat web dan alamat Markdown bagi halaman itu, serta tarikh kemas kini terakhirnya.',
	fullDocumentation: {
		other:
			'Dokumentasi: versi {version}, dijana daripada commit {commit} bertarikh {date}, {count} halaman',
	},
	fullLanguage: 'Bahasa: {languages}',
	fullIndex: 'Indeks: {url}',
};
