import type { MachineStrings } from '../types.js';

/** Hebrew. */
export const he: MachineStrings = {
	locale: 'he',
	maker: 'פיתוח: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'פלטפורמות: {platforms}',
	platformMinimum: '{platform} ({os} ואילך)',
	listSeparator: ', ',
	price: 'מחיר: {model}',
	priceList: 'מחיר: {model}. {prices}',
	status: 'סטטוס: {status}',
	statusReleased: 'הושקה',
	statusNearRelease: 'לקראת השקה, ועדיין לא זמינה להורדה',
	statusInDevelopment: 'בפיתוח, ועדיין לא זמינה',
	productPage: 'דף המוצר: {url}',
	privacyPolicy: 'מדיניות פרטיות: {url}',
	appStore: '\u200fApp Store: {url}',
	licence: 'רישיון: {name}, {url}',
	documentation: {
		one: 'תיעוד: גרסה {version}, עודכן לאחרונה ב-{date}, {count} דף',
		two: 'תיעוד: גרסה {version}, עודכן לאחרונה ב-{date}, {count} דפים',
		other: 'תיעוד: גרסה {version}, עודכן לאחרונה ב-{date}, {count} דפים',
	},
	fullTextName: 'הטקסט המלא',
	fullTextNote: 'כל דפי התיעוד הזה בקובץ אחד, לפי סדר הקריאה.',
	mcpName: 'שרת MCP',
	mcpNote:
		'סוכן בינה מלאכותית יכול לחפש בתיעוד הזה ולקרוא אותו דרך MCP Streamable HTTP, ללא התחברות.',
	searchName: 'חיפוש',
	searchNote: 'אותו חיפוש בפורמט JSON. יש להוסיף את מילות החיפוש אחרי \u2066q=\u2069.',
	licenceNote: 'הרישיון שלפיו מתפרסם התיעוד הזה.',
	fullTitle: 'התיעוד של {product}: הטקסט המלא',
	fullIntro:
		'כל דפי התיעוד של {product} בקובץ אחד, לפי סדר הקריאה. כל דף מתחיל בבלוק שבין שתי שורות של שלושה מקפים. בבלוק מופיעים הפרטים של הדף: הכותרת, התיאור, כתובת האינטרנט, כתובת ה-Markdown ותאריך העדכון האחרון.',
	fullDocumentation: {
		one: 'תיעוד: גרסה {version}, נוצר מ-commit {commit} מתאריך {date}, {count} דף',
		two: 'תיעוד: גרסה {version}, נוצר מ-commit {commit} מתאריך {date}, {count} דפים',
		other: 'תיעוד: גרסה {version}, נוצר מ-commit {commit} מתאריך {date}, {count} דפים',
	},
	fullLanguage: 'שפה: {languages}',
	fullIndex: 'אינדקס: {url}',
};
