import type { MachineStrings } from '../types.js';

/** Indonesian. */
export const id: MachineStrings = {
	locale: 'id',
	maker: 'Pengembang: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platform: {platforms}',
	platformMinimum: '{platform} ({os} atau yang lebih baru)',
	listSeparator: ', ',
	price: 'Harga: {model}',
	priceList: 'Harga: {model}. {prices}',
	status: 'Status: {status}',
	statusReleased: 'sudah dirilis',
	statusNearRelease: 'segera dirilis dan belum tersedia untuk diunduh',
	statusInDevelopment: 'dalam pengembangan dan belum tersedia',
	productPage: 'Halaman produk: {url}',
	privacyPolicy: 'Kebijakan Privasi: {url}',
	appStore: 'App Store: {url}',
	licence: 'Lisensi: {name}, {url}',
	documentation: {
		other: 'Dokumentasi: versi {version}, diperbarui pada {date}, {count} halaman',
	},
	fullTextName: 'Teks lengkap',
	fullTextNote: 'Semua halaman dokumentasi ini dalam satu file, sesuai urutan baca.',
	mcpName: 'Server MCP',
	mcpNote:
		'Agen AI dapat mencari dan membaca dokumentasi ini melalui MCP Streamable HTTP, tanpa masuk ke akun.',
	searchName: 'Pencarian',
	searchNote: 'Pencarian yang sama dalam format JSON. Masukkan kata yang dicari setelah q=.',
	licenceNote: 'Lisensi yang digunakan untuk menerbitkan dokumentasi ini.',
	fullTitle: 'Dokumentasi {product}, teks lengkap',
	fullIntro:
		'Semua halaman dokumentasi {product} dalam satu file, sesuai urutan baca. Setiap halaman dimulai dengan blok yang diapit dua baris, masing-masing berisi tiga tanda hubung. Blok itu memuat keterangan halaman tersebut: judul, deskripsi, alamat web, alamat Markdown, dan tanggal terakhir diperbarui.',
	fullDocumentation: {
		other:
			'Dokumentasi: versi {version}, dihasilkan dari commit {commit} tertanggal {date}, {count} halaman',
	},
	fullLanguage: 'Bahasa: {languages}',
	fullIndex: 'Indeks: {url}',
};
