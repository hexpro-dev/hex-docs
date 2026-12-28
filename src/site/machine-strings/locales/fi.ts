import type { MachineStrings } from '../types.js';

/** Finnish. */
export const fi: MachineStrings = {
	locale: 'fi',
	maker: 'Kehittäjä: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Alustat: {platforms}',
	platformMinimum: '{platform} ({os} tai uudempi)',
	listSeparator: ', ',
	price: 'Hinta: {model}',
	priceList: 'Hinta: {model}. {prices}',
	status: 'Tila: {status}',
	statusReleased: 'julkaistu',
	statusNearRelease: 'lähellä julkaisua, ei vielä ladattavissa',
	statusInDevelopment: 'kehitteillä, ei vielä saatavilla',
	productPage: 'Tuotesivu: {url}',
	privacyPolicy: 'Tietosuojakäytäntö: {url}',
	appStore: 'App Store: {url}',
	licence: 'Lisenssi: {name}, {url}',
	documentation: {
		one: 'Dokumentaatio: versio {version}, päivitetty {date}, {count} sivu',
		other: 'Dokumentaatio: versio {version}, päivitetty {date}, {count} sivua',
	},
	fullTextName: 'Kokoteksti',
	fullTextNote: 'Kaikki tämän dokumentaation sivut lukemisjärjestyksessä yhdessä tiedostossa.',
	mcpName: 'MCP-palvelin',
	mcpNote:
		'Tekoälyagentti voi hakea tästä dokumentaatiosta ja lukea sitä MCP Streamable HTTP:n kautta ilman kirjautumista.',
	searchName: 'Haku',
	searchNote: 'Sama haku JSON-muodossa. Kirjoita hakusanat parametrin q= perään.',
	licenceNote: 'Lisenssi, jolla tämä dokumentaatio on julkaistu.',
	fullTitle: '{product}: dokumentaation kokoteksti',
	fullIntro:
		'{product}: kaikki dokumentaation sivut lukemisjärjestyksessä yhdessä tiedostossa. Jokainen sivu alkaa lohkolla, joka on kahden kolmesta yhdysmerkistä koostuvan rivin välissä. Lohkossa on sivun otsikko, kuvaus, verkko-osoite, Markdown-osoite ja päivämäärä, jolloin sivu päivitettiin viimeksi.',
	fullDocumentation: {
		one: 'Dokumentaatio: versio {version}, luotu {date} päivätystä commitista {commit}, {count} sivu',
		other:
			'Dokumentaatio: versio {version}, luotu {date} päivätystä commitista {commit}, {count} sivua',
	},
	fullLanguage: 'Kieli: {languages}',
	fullIndex: 'Hakemisto: {url}',
};
