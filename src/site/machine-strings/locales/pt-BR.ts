import type { MachineStrings } from '../types.js';

/** Brazilian Portuguese. */
export const ptBR: MachineStrings = {
	locale: 'pt-BR',
	maker: 'Desenvolvido por {maker}, {url}',
	makerLegalName: '{name} ({legalName})',
	platforms: 'Plataformas: {platforms}',
	platformMinimum: '{platform} ({os} ou posterior)',
	listSeparator: ', ',
	price: 'Preço: {model}',
	priceList: 'Preço: {model}. {prices}',
	status: 'Situação: {status}',
	statusReleased: 'lançado',
	statusNearRelease: 'prestes a ser lançado e ainda não disponível para baixar',
	statusInDevelopment: 'em desenvolvimento e ainda não disponível',
	productPage: 'Página do produto: {url}',
	privacyPolicy: 'Política de Privacidade: {url}',
	appStore: 'App Store: {url}',
	licence: 'Licença: {name}, {url}',
	documentation: {
		one: 'Documentação: versão {version}, atualizada em {date}, {count} página',
		other: 'Documentação: versão {version}, atualizada em {date}, {count} páginas',
	},
	fullTextName: 'Texto completo',
	fullTextNote: 'Todas as páginas desta documentação em um único arquivo, na ordem de leitura.',
	mcpName: 'Servidor MCP',
	mcpNote:
		'Busca nesta documentação e leitura das páginas dela a partir de um agente de IA, por MCP Streamable HTTP, sem login.',
	searchName: 'Busca',
	searchNote: 'A mesma busca, em JSON. Coloque as palavras que quer buscar depois de q=.',
	licenceNote: 'A licença sob a qual esta documentação é publicada.',
	fullTitle: 'Documentação do {product}, texto completo',
	fullIntro:
		'Todas as páginas da documentação do {product} em um único arquivo, na ordem de leitura. Cada página começa com um bloco, entre duas linhas de três hifens, que informa o título, a descrição, o endereço na web, o endereço da versão em Markdown e a data da última atualização.',
	fullDocumentation: {
		one: 'Documentação: versão {version}, gerada a partir do commit {commit} de {date}, {count} página',
		other:
			'Documentação: versão {version}, gerada a partir do commit {commit} de {date}, {count} páginas',
	},
	fullLanguage: 'Idioma: {languages}',
	fullIndex: 'Índice: {url}',
};
