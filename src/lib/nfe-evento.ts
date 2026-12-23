/** Evento de cancelamento de NF-e (tpEvento 110111). Função pura: monta o XML sem assinatura. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const MIN_JUSTIFICATIVA = 15;

export function montarCancelamento(p: {
  cnpj: string; chave: string; nProt: string; xJust: string; ambiente: 1 | 2; dataEvento?: Date;
}): string {
  const xJust = p.xJust.trim().replace(/\s+/g, " ");
  if (xJust.length < MIN_JUSTIFICATIVA) throw new Error(`A justificativa precisa ter no mínimo ${MIN_JUSTIFICATIVA} caracteres.`);
  if (xJust.length > 255) throw new Error("A justificativa pode ter no máximo 255 caracteres.");
  const dh = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).format(p.dataEvento ?? new Date()).replace(" ", "T") + "-03:00";
  const id = `ID110111${p.chave}01`;
  return (
    `<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><infEvento Id="${id}"><cOrgao>${p.chave.slice(0, 2)}</cOrgao>` +
    `<tpAmb>${p.ambiente}</tpAmb><CNPJ>${p.cnpj}</CNPJ><chNFe>${p.chave}</chNFe><dhEvento>${dh}</dhEvento><tpEvento>110111</tpEvento>` +
    `<nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>Cancelamento</descEvento>` +
    `<nProt>${esc(p.nProt)}</nProt><xJust>${esc(xJust)}</xJust></detEvento></infEvento></evento>`
  );
}

export const MIN_CORRECAO = 15;
export const MAX_CORRECAO = 1000;
export const MAX_CARTAS = 20;

const COND_USO =
  "A Carta de Correcao e disciplinada pelo paragrafo 1o-A do art. 7o do Convenio S/N, de 15 de dezembro de 1970 e pode ser utilizada para regularizacao de erro ocorrido na emissao de documento fiscal, desde que o erro nao esteja relacionado com: I - as variaveis que determinam o valor do imposto tais como: base de calculo, aliquota, diferenca de preco, quantidade, valor da operacao ou da prestacao; II - a correcao de dados cadastrais que implique mudanca do remetente ou do destinatario; III - a data de emissao ou de saida.";

/** Carta de Correção (tpEvento 110110). Função pura: monta o XML sem assinatura. */
export function montarCartaCorrecao(p: {
  cnpj: string; chave: string; xCorrecao: string; seq: number; ambiente: 1 | 2; dataEvento?: Date;
}): string {
  const xCorrecao = p.xCorrecao.trim().replace(/\s+/g, " ");
  if (xCorrecao.length < MIN_CORRECAO) throw new Error(`A correção precisa ter no mínimo ${MIN_CORRECAO} caracteres.`);
  if (xCorrecao.length > MAX_CORRECAO) throw new Error(`A correção pode ter no máximo ${MAX_CORRECAO} caracteres.`);
  if (p.seq < 1 || p.seq > MAX_CARTAS) throw new Error(`Limite de ${MAX_CARTAS} cartas de correção por nota.`);
  const dh = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).format(p.dataEvento ?? new Date()).replace(" ", "T") + "-03:00";
  const id = `ID110110${p.chave}${String(p.seq).padStart(2, "0")}`;
  return (
    `<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><infEvento Id="${id}"><cOrgao>${p.chave.slice(0, 2)}</cOrgao>` +
    `<tpAmb>${p.ambiente}</tpAmb><CNPJ>${p.cnpj}</CNPJ><chNFe>${p.chave}</chNFe><dhEvento>${dh}</dhEvento><tpEvento>110110</tpEvento>` +
    `<nSeqEvento>${p.seq}</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>Carta de Correcao</descEvento>` +
    `<xCorrecao>${esc(xCorrecao)}</xCorrecao><xCondUso>${COND_USO}</xCondUso></detEvento></infEvento></evento>`
  );
}
