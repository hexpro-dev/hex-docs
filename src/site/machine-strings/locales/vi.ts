import type { MachineStrings } from '../types.js';

/** Vietnamese. */
export const vi: MachineStrings = {
	locale: 'vi',
	maker: 'Nhà phát triển: {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Nền tảng: {platforms}',
	platformMinimum: '{platform} ({os} trở lên)',
	listSeparator: ', ',
	price: 'Giá: {model}',
	priceList: 'Giá: {model}. {prices}',
	status: 'Trạng thái: {status}',
	statusReleased: 'đã ra mắt',
	statusNearRelease: 'sắp ra mắt và chưa thể tải về',
	statusInDevelopment: 'đang phát triển và chưa thể sử dụng',
	productPage: 'Trang sản phẩm: {url}',
	privacyPolicy: 'Chính sách quyền riêng tư: {url}',
	appStore: 'App Store: {url}',
	licence: 'Giấy phép: {name}, {url}',
	documentation: {
		other: 'Tài liệu hướng dẫn: phiên bản {version}, cập nhật ngày {date}, {count} trang',
	},
	fullTextName: 'Toàn văn',
	fullTextNote: 'Tất cả các trang của tài liệu hướng dẫn này, gộp vào một tệp theo thứ tự đọc.',
	mcpName: 'Máy chủ MCP',
	mcpNote:
		'Tác nhân AI có thể tìm kiếm và đọc tài liệu hướng dẫn này qua MCP Streamable HTTP mà không cần đăng nhập.',
	searchName: 'Tìm kiếm',
	searchNote:
		'Chức năng tìm kiếm giống như trên trang web, trả kết quả ở dạng JSON. Thêm từ cần tìm vào sau q=.',
	licenceNote: 'Tài liệu hướng dẫn này được phát hành theo giấy phép này.',
	fullTitle: 'Toàn văn tài liệu hướng dẫn {product}',
	fullIntro:
		'Tất cả các trang của tài liệu hướng dẫn {product}, gộp vào một tệp theo thứ tự đọc. Mỗi trang bắt đầu bằng một khối nằm giữa hai dòng, mỗi dòng gồm ba dấu gạch nối. Khối này cho biết tiêu đề, mô tả, địa chỉ web, địa chỉ Markdown và ngày cập nhật lần cuối của trang.',
	fullDocumentation: {
		other:
			'Tài liệu hướng dẫn: phiên bản {version}, được tạo từ commit {commit} ngày {date}, {count} trang',
	},
	fullLanguage: 'Ngôn ngữ: {languages}',
	fullIndex: 'Chỉ mục: {url}',
};
