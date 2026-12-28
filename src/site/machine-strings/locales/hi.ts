import type { MachineStrings } from '../types.js';

/** Hindi. */
export const hi: MachineStrings = {
	locale: 'hi',
	maker: 'डेवलपर: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'प्लेटफ़ॉर्म: {platforms}',
	platformMinimum: '{platform} ({os} या उसके बाद का वर्शन)',
	listSeparator: ', ',
	price: 'कीमत: {model}',
	priceList: 'कीमत: {model}। {prices}',
	status: 'स्थिति: {status}',
	statusReleased: 'रिलीज़ हो चुका है',
	statusNearRelease: 'रिलीज़ होने वाला है और अभी डाउनलोड के लिए उपलब्ध नहीं है',
	statusInDevelopment: 'डेवलप किया जा रहा है और अभी उपलब्ध नहीं है',
	productPage: 'प्रॉडक्ट पेज: {url}',
	privacyPolicy: 'गोपनीयता नीति: {url}',
	appStore: 'App Store: {url}',
	licence: 'लाइसेंस: {name}, {url}',
	documentation: {
		one: 'डॉक्यूमेंटेशन: वर्शन {version}, अंतिम अपडेट {date}, {count} पेज',
		other: 'डॉक्यूमेंटेशन: वर्शन {version}, अंतिम अपडेट {date}, {count} पेज',
	},
	fullTextName: 'पूरा टेक्स्ट',
	fullTextNote: 'इस डॉक्यूमेंटेशन के सभी पेज एक ही फ़ाइल में, पढ़ने के क्रम में दिए गए हैं।',
	mcpName: 'MCP सर्वर',
	mcpNote:
		'MCP Streamable HTTP के ज़रिए कोई AI एजेंट इस डॉक्यूमेंटेशन में खोज सकता है और इसे पढ़ सकता है। साइन इन करने की ज़रूरत नहीं है।',
	searchName: 'खोज',
	searchNote: 'यह वही खोज है, JSON के रूप में। जिन शब्दों को खोजना है, उन्हें q= के बाद लिखें।',
	licenceNote: 'यह डॉक्यूमेंटेशन इसी लाइसेंस के तहत पब्लिश किया गया है।',
	fullTitle: '{product} का डॉक्यूमेंटेशन: पूरा टेक्स्ट',
	fullIntro:
		'{product} के डॉक्यूमेंटेशन के सभी पेज एक ही फ़ाइल में, पढ़ने के क्रम में दिए गए हैं। हर पेज ऐसे ब्लॉक से शुरू होता है, जो तीन-तीन हाइफ़न वाली दो लाइनों के बीच होता है। इस ब्लॉक में पेज का शीर्षक, विवरण, वेब पता, Markdown पता और अंतिम अपडेट की तारीख होती है।',
	fullDocumentation: {
		one: 'डॉक्यूमेंटेशन: वर्शन {version}, {date} के कमिट {commit} से बनाया गया, {count} पेज',
		other: 'डॉक्यूमेंटेशन: वर्शन {version}, {date} के कमिट {commit} से बनाया गया, {count} पेज',
	},
	fullLanguage: 'भाषा: {languages}',
	fullIndex: 'इंडेक्स: {url}',
};
