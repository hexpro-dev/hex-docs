import type { MachineStrings } from '../types.js';

/** Korean. */
export const ko: MachineStrings = {
	locale: 'ko',
	maker: '개발사: {maker}, {url}',
	makerLegalName: '{name}({legalName})',
	platforms: '지원 플랫폼: {platforms}',
	platformMinimum: '{platform}({os} 이상)',
	listSeparator: ', ',
	price: '가격: {model}',
	priceList: '가격: {model}. {prices}',
	status: '상태: {status}',
	statusReleased: '출시됨',
	statusNearRelease: '곧 출시 예정이며 아직 다운로드할 수 없음',
	statusInDevelopment: '개발 중이며 아직 이용할 수 없음',
	productPage: '제품 페이지: {url}',
	privacyPolicy: '개인정보 처리방침: {url}',
	appStore: 'App Store: {url}',
	licence: '라이선스: {name}, {url}',
	documentation: {
		other: '문서: 버전 {version}, 마지막 업데이트 {date}, 페이지 {count}개',
	},
	fullTextName: '전체 텍스트',
	fullTextNote: '이 문서의 모든 페이지를 읽는 순서대로 한 파일에 담았습니다.',
	mcpName: 'MCP 서버',
	mcpNote: 'AI 에이전트가 로그인 없이 MCP Streamable HTTP로 이 문서를 검색하고 읽을 수 있습니다.',
	searchName: '검색',
	searchNote: '같은 검색을 JSON으로 제공합니다. q= 뒤에 검색어를 넣으세요.',
	licenceNote: '이 문서는 이 라이선스에 따라 게시됩니다.',
	fullTitle: '{product} 문서 전체 텍스트',
	fullIntro:
		'{product} 문서의 모든 페이지를 읽는 순서대로 한 파일에 담았습니다. 각 페이지는 하이픈 세 개로 된 두 줄 사이에 놓인 블록으로 시작합니다. 이 블록에는 페이지의 제목, 설명, 웹 주소, Markdown 주소와 마지막 업데이트 날짜가 들어 있습니다.',
	fullDocumentation: {
		other: '문서: 버전 {version}, {date}의 커밋 {commit}에서 생성, 페이지 {count}개',
	},
	fullLanguage: '언어: {languages}',
	fullIndex: '색인: {url}',
};
