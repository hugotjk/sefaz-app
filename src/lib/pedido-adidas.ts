/**
 * Planilha de pedido do portal adidas (um arquivo por loja): linha = artigo × cor × tamanho, com EAN, PB (custo),
 * PDV e a quantidade pedida na coluna Qty (ou Total Qty). A loja e o grupo vêm do NOME do arquivo.
 */
import ExcelJS from "exceljs";

export interface ProdutoAdidas {
  ref: string; descricao: string | null; cor: string | null; grupoProduto: string | null; custo: number | null; pdv: number | null;
  extras: { eans: Record<string, string>; entrega?: string; genero?: string; categoria?: string };
  tamanhos: Record<string, number>;
}
export interface LeituraAdidas { ehAdidas: boolean; produtos: ProdutoAdidas[]; pecas: number; valor: number; linhas: number }

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
const txt = (v: any): string => {
  if (v == null) return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "object") { if ("result" in v) return txt(v.result); if ("richText" in v) return v.richText.map((r: any) => r.text).join(""); if ("text" in v) return String(v.text); }
  return String(v).trim();
};
const num = (v: any): number => {
  if (v && typeof v === "object" && "result" in v) v = v.result;
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

export async function lerAdidas(buf: Buffer | ArrayBuffer): Promise<LeituraAdidas> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  const vazio: LeituraAdidas = { ehAdidas: false, produtos: [], pecas: 0, valor: 0, linhas: 0 };
  for (const ws of wb.worksheets) {
    let hr = 0; const col: Record<string, number> = {};
    for (let r = 1; r <= 12 && !hr; r++) {
      const hs: Record<string, number> = {};
      ws.getRow(r).eachCell({ includeEmpty: false }, (cell, c) => { hs[norm(txt(cell.value))] = c; });
      if (hs["ARTICLE NUMBER"] && hs["TAMANHO"] && (hs["QTY"] || hs["TOTAL QTY"])) { hr = r; Object.assign(col, hs); }
    }
    if (!hr) continue;
    const cQ = col["QTY"] ?? col["TOTAL QTY"];
    const por = new Map<string, ProdutoAdidas>();
    let linhas = 0, pecas = 0, valor = 0;
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r); const ref = txt(row.getCell(col["ARTICLE NUMBER"]).value);
      if (!ref) continue; linhas++;
      const q = num(row.getCell(cQ).value) || (col["TOTAL QTY"] ? num(row.getCell(col["TOTAL QTY"]).value) : 0);
      if (q <= 0) continue;
      const tam = txt(row.getCell(col["TAMANHO"]).value) || "U";
      let p = por.get(ref);
      if (!p) {
        const cor = col["COLOR"] ? txt(row.getCell(col["COLOR"]).value) : "";
        p = {
          ref, descricao: col["ARTICLE NAME"] ? txt(row.getCell(col["ARTICLE NAME"]).value) || null : null,
          cor: cor && cor.toUpperCase() !== "NONE" ? cor : null, grupoProduto: col["TIPO PRODUTO"] ? txt(row.getCell(col["TIPO PRODUTO"]).value) || null : null,
          custo: col["PB"] ? num(row.getCell(col["PB"]).value) || null : null, pdv: col["PDV"] ? num(row.getCell(col["PDV"]).value) || null : null,
          extras: { eans: {}, entrega: col["REQUESTED DELIVERY DATE"] ? txt(row.getCell(col["REQUESTED DELIVERY DATE"]).value) || undefined : undefined,
            genero: col["GENERO DE PRODUTO"] ? txt(row.getCell(col["GENERO DE PRODUTO"]).value) || undefined : undefined,
            categoria: col["CATEGORIA"] ? txt(row.getCell(col["CATEGORIA"]).value) || undefined : undefined },
          tamanhos: {},
        };
        por.set(ref, p);
      }
      p.tamanhos[tam] = (p.tamanhos[tam] ?? 0) + q;
      const ean = col["EAN"] ? txt(row.getCell(col["EAN"]).value).replace(/\D/g, "") : "";
      if (ean) p.extras.eans[tam] = ean;
      pecas += q; valor += q * (p.custo ?? 0);
    }
    return { ehAdidas: true, produtos: [...por.values()], pecas, valor, linhas };
  }
  return vazio;
}

/** "adidas_Flamengo_-_SS27_-_MF_-_G2_-_BARRA_FLA.xlsx" ou "..._P2_-_MF_-_BARRA_FLA_G2.xlsx" → { loja: "BARRA FLA", grupo: "G2", revisao } */
export function lojaGrupoDoNome(nome: string): { loja: string; grupo: string | null; revisao: boolean } {
  const base = nome.replace(/\.xlsx$/i, "");
  // aceita "adidas Flamengo - SS27 - MF - G1 - GAVEA FLA", "..._-_MF_-_G2_-_BARRA_FLA" e "BARRA FLA G2"
  const partes = base.split(/\s+-\s+|_-_|_/).map((x) => x.trim()).filter(Boolean);
  const iMF = partes.findIndex((x) => x.toUpperCase() === "MF");
  const resto = (iMF >= 0 ? partes.slice(iMF + 1) : partes);
  let grupo: string | null = null; let revisao = false; const loja: string[] = [];
  for (const parte of resto) {
    for (const p of parte.split(/\s+/)) {
      if (/^MF$/i.test(p)) continue;
      if (/^G\d+$/i.test(p)) grupo = p.toUpperCase();
      else if (/^REVIS[AÃ]O$/i.test(p)) revisao = true;
      else if (/^P\d+$/i.test(p) || /^SS\d+|^FW\d+/i.test(p) || /^adidas$|^Flamengo$/i.test(p)) continue;
      else loja.push(p);
    }
  }
  return { loja: loja.join(" ").toUpperCase(), grupo, revisao };
}

/** Coleção sugerida pelo nome do arquivo: "SS27 P2". */
export function colecaoDoNome(nome: string): string {
  const t = nome.replace(/\.xlsx$/i, "").split(/[\s_\-]+/);
  const est = t.find((x) => /^(SS|FW)\d+$/i.test(x)); const parte = t.find((x) => /^P\d+$/i.test(x));
  return [est?.toUpperCase(), parte?.toUpperCase()].filter(Boolean).join(" ");
}
