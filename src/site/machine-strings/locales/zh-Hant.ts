import type { MachineStrings } from '../types.js';

/** Traditional Chinese. */
export const zhHant: MachineStrings = {
	locale: 'zh-Hant',
	maker: '開發者：{maker}，{url}',
	makerLegalName: '{name}（{legalName}）',
	platforms: '平台：{platforms}',
	platformMinimum: '{platform}（{os} 或以上版本）',
	listSeparator: '、',
	price: '價格：{model}',
	priceList: '價格：{model}。{prices}',
	status: '狀態：{status}',
	statusReleased: '現已推出',
	statusNearRelease: '即將推出，尚未開放下載',
	statusInDevelopment: '開發中，尚未推出',
	productPage: '產品頁面：{url}',
	privacyPolicy: '隱私權政策：{url}',
	appStore: 'App Store：{url}',
	licence: '授權條款：{name}，{url}',
	documentation: {
		other: '說明文件：{version} 版，上次更新於 {date}，共 {count} 個頁面',
	},
	fullTextName: '全文',
	fullTextNote: '本說明文件的所有頁面，依閱讀順序合併為一個檔案。',
	mcpName: 'MCP 伺服器',
	mcpNote: 'AI 代理程式可以透過 MCP Streamable HTTP 搜尋並閱讀本說明文件，不需要登入。',
	searchName: '搜尋',
	searchNote: '以 JSON 格式提供相同的搜尋功能。請將要搜尋的字詞放在 q= 後面。',
	licenceNote: '本說明文件採用的授權條款。',
	fullTitle: '{product}說明文件全文',
	fullIntro:
		'{product}說明文件的所有頁面，依閱讀順序合併為一個檔案。每個頁面開頭都有一個區塊，上下各以一行三個連字號為界，列出該頁面的標題、描述、網頁網址、Markdown 網址和上次更新日期。',
	fullDocumentation: {
		other: '說明文件：{version} 版，由 {date} 的提交 {commit} 產生，共 {count} 個頁面',
	},
	fullLanguage: '語言：{languages}',
	fullIndex: '索引：{url}',
};
