import type { MachineStrings } from '../types.js';

/** Japanese. */
export const ja: MachineStrings = {
	locale: 'ja',
	maker: '開発元：{maker}、{url}',
	makerLegalName: '{name}（{legalName}）',
	platforms: '対応環境：{platforms}',
	platformMinimum: '{platform}（{os} 以降）',
	listSeparator: '、',
	price: '価格：{model}',
	priceList: '価格：{model}。{prices}',
	status: '状況：{status}',
	statusReleased: '配信中',
	statusNearRelease: '近日公開予定で、まだダウンロードできません',
	statusInDevelopment: '開発中で、まだ利用できません',
	productPage: '製品ページ：{url}',
	privacyPolicy: 'プライバシーポリシー：{url}',
	appStore: 'App Store：{url}',
	licence: 'ライセンス：{name}、{url}',
	documentation: {
		other: 'ドキュメント：バージョン {version}、最終更新日 {date}、{count} ページ',
	},
	fullTextName: '全文',
	fullTextNote: 'このドキュメントの全ページを、読む順に単一のファイルにまとめたものです。',
	mcpName: 'MCP サーバー',
	mcpNote:
		'AI エージェントから MCP Streamable HTTP 経由で、このドキュメントを検索して読めます。サインインは不要です。',
	searchName: '検索',
	searchNote: '同じ検索を JSON で利用できます。検索語は q= の後に指定してください。',
	licenceNote: 'このドキュメントは、このライセンスのもとで公開されています。',
	fullTitle: '{product}のドキュメント（全文）',
	fullIntro:
		'{product}のドキュメントの全ページを、読む順に単一のファイルにまとめたものです。各ページは、ハイフンを 3 つ並べた行で上下を挟んだブロックで始まります。このブロックには、ページのタイトル、説明、Web アドレス、Markdown アドレス、最終更新日が記されています。',
	fullDocumentation: {
		other:
			'ドキュメント：バージョン {version}、{date} のコミット {commit} から生成、{count} ページ',
	},
	fullLanguage: '言語：{languages}',
	fullIndex: 'インデックス：{url}',
};
