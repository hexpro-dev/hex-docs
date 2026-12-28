import type { MachineStrings } from '../types.js';

/** Simplified Chinese. */
export const zh: MachineStrings = {
	locale: 'zh',
	maker: '开发者：{maker}，{url}',
	makerLegalName: '{name}（{legalName}）',
	platforms: '平台：{platforms}',
	platformMinimum: '{platform}（{os} 或更高版本）',
	listSeparator: '、',
	price: '价格：{model}',
	priceList: '价格：{model}。{prices}',
	status: '状态：{status}',
	statusReleased: '现已上架',
	statusNearRelease: '即将推出，尚未开放下载',
	statusInDevelopment: '开发中，尚未推出',
	productPage: '产品页面：{url}',
	privacyPolicy: '隐私政策：{url}',
	appStore: 'App Store：{url}',
	licence: '许可协议：{name}，{url}',
	documentation: {
		other: '文档：{version} 版本，最后更新于 {date}，共 {count} 个页面',
	},
	fullTextName: '全文',
	fullTextNote: '本文档的全部页面，按阅读顺序合并在一个文件中。',
	mcpName: 'MCP 服务器',
	mcpNote: 'AI 智能体可通过 MCP Streamable HTTP 搜索和阅读本文档，无需登录。',
	searchName: '搜索',
	searchNote: '相同的搜索，结果为 JSON 格式。将搜索词放在 q= 之后。',
	licenceNote: '本文档采用的许可协议。',
	fullTitle: '{product}文档全文',
	fullIntro:
		'{product}文档的全部页面，按阅读顺序合并在一个文件中。每个页面以一个信息块开头，信息块上下各以一行三个连字符为界，列出该页面的标题、描述、网址、Markdown 地址和最后更新日期。',
	fullDocumentation: {
		other: '文档：{version} 版本，基于 {date} 的提交 {commit} 生成，共 {count} 个页面',
	},
	fullLanguage: '语言：{languages}',
	fullIndex: '索引：{url}',
};
