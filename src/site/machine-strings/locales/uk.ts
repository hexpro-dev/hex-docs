import type { MachineStrings } from '../types.js';

/** Ukrainian. */
export const uk: MachineStrings = {
	locale: 'uk',
	maker: 'Розробник: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Платформи: {platforms}',
	platformMinimum: '{platform} ({os} або новіша версія)',
	listSeparator: ', ',
	price: 'Ціна: {model}',
	priceList: 'Ціна: {model}. {prices}',
	status: 'Статус: {status}',
	statusReleased: 'випущено',
	statusNearRelease: 'незабаром вийде, ще недоступно для завантаження',
	statusInDevelopment: 'у розробці, ще недоступно',
	productPage: 'Сторінка продукту: {url}',
	privacyPolicy: 'Політика конфіденційності: {url}',
	appStore: 'App Store: {url}',
	licence: 'Ліцензія: {name}, {url}',
	documentation: {
		one: 'Документація: версія {version}, оновлено {date}, {count} сторінка',
		few: 'Документація: версія {version}, оновлено {date}, {count} сторінки',
		many: 'Документація: версія {version}, оновлено {date}, {count} сторінок',
		other: 'Документація: версія {version}, оновлено {date}, {count} сторінки',
	},
	fullTextName: 'Повний текст',
	fullTextNote: 'Усі сторінки цієї документації в одному файлі, у порядку читання.',
	mcpName: 'MCP-сервер',
	mcpNote:
		'ШІ-агент може шукати й читати цю документацію через MCP Streamable HTTP, без входу в обліковий запис.',
	searchName: 'Пошук',
	searchNote: 'Той самий пошук у форматі JSON. Допишіть пошукові слова після q=.',
	licenceNote: 'Ліцензія, на умовах якої опубліковано цю документацію.',
	fullTitle: 'Повний текст документації {product}',
	fullIntro:
		'Усі сторінки документації {product} в одному файлі, у порядку читання. Кожна сторінка починається з блоку між двома рядками з трьох дефісів. У блоці вказано назву й опис сторінки, її вебадресу, адресу Markdown-версії та дату останнього оновлення.',
	fullDocumentation: {
		one: 'Документація: версія {version}, згенеровано з коміту {commit} від {date}, {count} сторінка',
		few: 'Документація: версія {version}, згенеровано з коміту {commit} від {date}, {count} сторінки',
		many: 'Документація: версія {version}, згенеровано з коміту {commit} від {date}, {count} сторінок',
		other:
			'Документація: версія {version}, згенеровано з коміту {commit} від {date}, {count} сторінки',
	},
	fullLanguage: 'Мова: {languages}',
	fullIndex: 'Індекс: {url}',
};
