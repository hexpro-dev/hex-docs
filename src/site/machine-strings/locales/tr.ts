import type { MachineStrings } from '../types.js';

/** Turkish. */
export const tr: MachineStrings = {
	locale: 'tr',
	maker: 'Geliştirici: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Platformlar: {platforms}',
	platformMinimum: '{platform} ({os} veya sonrası)',
	listSeparator: ', ',
	price: 'Fiyat: {model}',
	priceList: 'Fiyat: {model}. {prices}',
	status: 'Durum: {status}',
	statusReleased: 'yayımlandı',
	statusNearRelease: 'yakında yayımlanacak, henüz indirilemiyor',
	statusInDevelopment: 'geliştiriliyor, henüz kullanılamıyor',
	productPage: 'Ürün sayfası: {url}',
	privacyPolicy: 'Gizlilik Politikası: {url}',
	appStore: 'App Store: {url}',
	licence: 'Lisans: {name}, {url}',
	documentation: {
		one: 'Dokümantasyon: {version} sürümü, son güncelleme {date}, {count} sayfa',
		other: 'Dokümantasyon: {version} sürümü, son güncelleme {date}, {count} sayfa',
	},
	fullTextName: 'Tam metin',
	fullTextNote: 'Bu dokümantasyonun tüm sayfaları, okuma sırasına göre tek dosyada.',
	mcpName: 'MCP sunucusu',
	mcpNote:
		'Yapay zekâ ajanları, oturum açmadan MCP Streamable HTTP üzerinden bu dokümantasyonda arama yapabilir ve sayfaları okuyabilir.',
	searchName: 'Arama',
	searchNote: 'Aynı arama, JSON biçiminde. Aranacak sözcükleri q= parametresinden sonra ekleyin.',
	licenceNote: 'Bu dokümantasyonun yayımlandığı lisans.',
	fullTitle: '{product} dokümantasyonunun tam metni',
	fullIntro:
		'{product} dokümantasyonunun tüm sayfaları, okuma sırasına göre tek dosyada. Her sayfa, her biri üç kısa çizgiden oluşan iki satır arasındaki bir blokla başlar. Bu blokta sayfanın başlığı, açıklaması, web adresi, Markdown adresi ve son güncellendiği tarih yer alır.',
	fullDocumentation: {
		one: "Dokümantasyon: {version} sürümü, {date} tarihli {commit} commit'inden oluşturulan {count} sayfa",
		other:
			"Dokümantasyon: {version} sürümü, {date} tarihli {commit} commit'inden oluşturulan {count} sayfa",
	},
	fullLanguage: 'Dil: {languages}',
	fullIndex: 'Dizin: {url}',
};
