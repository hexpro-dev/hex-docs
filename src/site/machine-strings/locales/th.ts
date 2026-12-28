import type { MachineStrings } from '../types.js';

/** Thai. */
export const th: MachineStrings = {
	locale: 'th',
	maker: 'ผู้พัฒนา: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'แพลตฟอร์มที่รองรับ: {platforms}',
	platformMinimum: '{platform} ({os} ขึ้นไป)',
	listSeparator: ', ',
	price: 'ราคา: {model}',
	priceList: 'ราคา: {model} ({prices})',
	status: 'สถานะ: {status}',
	statusReleased: 'เผยแพร่แล้ว',
	statusNearRelease: 'ใกล้เผยแพร่ และยังไม่เปิดให้ดาวน์โหลด',
	statusInDevelopment: 'กำลังพัฒนา และยังไม่เปิดให้ใช้งาน',
	productPage: 'หน้าเว็บของผลิตภัณฑ์: {url}',
	privacyPolicy: 'นโยบายความเป็นส่วนตัว: {url}',
	appStore: 'App Store: {url}',
	licence: 'สัญญาอนุญาต: {name}, {url}',
	documentation: {
		other: 'เอกสารประกอบ: เวอร์ชัน {version} มี {count} หน้า และอัปเดตล่าสุดเมื่อ {date}',
	},
	fullTextName: 'เนื้อหาฉบับเต็ม',
	fullTextNote: 'ทุกหน้าของเอกสารประกอบนี้อยู่ในไฟล์เดียว โดยเรียงตามลำดับการอ่าน',
	mcpName: 'เซิร์ฟเวอร์ MCP',
	mcpNote:
		'เอเจนต์ AI ค้นหาและอ่านเอกสารประกอบนี้ผ่าน MCP Streamable HTTP ได้ โดยไม่ต้องลงชื่อเข้าใช้',
	searchName: 'การค้นหา',
	searchNote: 'การค้นหาเดียวกันในรูปแบบ JSON โดยป้อนคำที่ต้องการค้นหาไว้หลัง q=',
	licenceNote: 'เอกสารประกอบนี้เผยแพร่ภายใต้สัญญาอนุญาตนี้',
	fullTitle: 'เอกสารประกอบของ {product}: เนื้อหาฉบับเต็ม',
	fullIntro:
		'ทุกหน้าในเอกสารประกอบของ {product} อยู่ในไฟล์เดียว เรียงตามลำดับการอ่าน โดยแต่ละหน้าขึ้นต้นด้วยบล็อกระหว่าง 2 บรรทัดที่มียัติภังค์ (-) บรรทัดละ 3 ตัว บล็อกนี้ระบุข้อมูลของหน้านั้น ได้แก่ ชื่อเรื่อง คำอธิบาย ที่อยู่เว็บ ที่อยู่ Markdown และวันที่อัปเดตล่าสุด',
	fullDocumentation: {
		other:
			'เอกสารประกอบ: เวอร์ชัน {version} มี {count} หน้า และสร้างจากคอมมิต {commit} ลงวันที่ {date}',
	},
	fullLanguage: 'ภาษา: {languages}',
	fullIndex: 'ดัชนี: {url}',
};
