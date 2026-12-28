import type { MachineStrings } from '../types.js';

/** Bengali. */
export const bn: MachineStrings = {
	locale: 'bn',
	maker: 'ডেভেলপার: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'প্ল্যাটফর্ম: {platforms}',
	platformMinimum: '{platform} ({os} বা তার পরের ভার্সন)',
	listSeparator: ', ',
	price: 'দাম: {model}',
	priceList: 'দাম: {model}। {prices}',
	status: 'অবস্থা: {status}',
	statusReleased: 'প্রকাশ করা হয়েছে',
	statusNearRelease: 'শীঘ্রই প্রকাশ করা হবে, এখনও ডাউনলোড করা যায় না',
	statusInDevelopment: 'তৈরি হচ্ছে, এখনও পাওয়া যায় না',
	productPage: 'প্রোডাক্ট পেজ: {url}',
	privacyPolicy: 'গোপনীয়তা নীতি: {url}',
	appStore: 'App Store: {url}',
	licence: 'লাইসেন্স: {name}, {url}',
	documentation: {
		one: 'ডকুমেন্টেশন: সংস্করণ {version}, সর্বশেষ আপডেট {date}, {count}টি পেজ',
		other: 'ডকুমেন্টেশন: সংস্করণ {version}, সর্বশেষ আপডেট {date}, {count}টি পেজ',
	},
	fullTextName: 'সম্পূর্ণ টেক্সট',
	fullTextNote: 'এই ডকুমেন্টেশনের সব পেজ একটি ফাইলে, পড়ার ক্রম অনুযায়ী দেওয়া আছে।',
	mcpName: 'MCP সার্ভার',
	mcpNote:
		'AI এজেন্ট থেকে MCP Streamable HTTP-এর মাধ্যমে এই ডকুমেন্টেশনে সার্চ করা ও এটি পড়া যায়। সাইন ইন করতে হয় না।',
	searchName: 'সার্চ',
	searchNote: 'একই সার্চ JSON হিসেবে পাওয়া যায়। যে শব্দগুলো খুঁজতে চান, সেগুলো q= অংশের পরে দিন।',
	licenceNote: 'এই ডকুমেন্টেশন এই লাইসেন্সের অধীনে প্রকাশ করা হয়েছে।',
	fullTitle: '{product} ডকুমেন্টেশন: সম্পূর্ণ টেক্সট',
	fullIntro:
		'{product} ডকুমেন্টেশনের সব পেজ একটি ফাইলে, পড়ার ক্রম অনুযায়ী দেওয়া আছে। প্রতিটি পেজের শুরুতে তিনটি করে হাইফেন দিয়ে লেখা দুটি লাইনের মাঝখানে একটি ব্লক থাকে। এই ব্লকে পেজটির শিরোনাম, বিবরণ, ওয়েব অ্যাড্রেস, Markdown অ্যাড্রেস ও সর্বশেষ আপডেটের তারিখ থাকে।',
	fullDocumentation: {
		one: 'ডকুমেন্টেশন: সংস্করণ {version}, {date} তারিখের কমিট {commit} থেকে তৈরি, {count}টি পেজ',
		other: 'ডকুমেন্টেশন: সংস্করণ {version}, {date} তারিখের কমিট {commit} থেকে তৈরি, {count}টি পেজ',
	},
	fullLanguage: 'ভাষা: {languages}',
	fullIndex: 'ইনডেক্স: {url}',
};
