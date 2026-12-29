/**
 * Leitura de planilhas de pedido dos fornecedores → formato único do app.
 * Layout reconhecido nesta versão: uma aba por grupo de lojas ("G1", "G2"...) com uma linha por produto/cor,
 * colunas de custo/PDV e uma coluna por tamanho (Dubs, Thug Nine, Farm Alto). Outros layouts entram pelo assistente.
 */
import ExcelJS from "exceljs";

export interface ProdutoLido {
  ref: string; descricao: string | null; cor: string | null; grupoProduto: string | null;
  custo: number | null; pdv: number | null; extras: Record<string, string | number>;
  /** quantidades por grupo e tamanho: { G1: { P: 2, M: 4 } } */
  qtd: Record<string, Record<string, number>>;
  fotoIdx?: number; // índice da imagem na planilha (para extrair depois)
}
export interface AnalisePlanilha {
  layout: "abas-grupo" | "desconhecido";
  abasLidas: string[]; produtos: ProdutoLido[]; grupos: string[]; tamanhos: string[];
  lojas: { codigo: string; cnpj: string | null; gestor: string | null; grupo: string | null }[];
  avisos: string[]; totalPecas: number; totalValor: number;
}

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
const TAM = /^(PP|P|M|G|GG|XG|XGG|EG|EGG|3G|4G|U|UN|UNICO|\d{1,2}(\/\d{1,2})?|\d{2}\/\d{2}|\d{1,2}M|RN)$/;
const txt = (v: any): string => {
  if (v == null) return "";
  if (typeof v === "object") { if ("result" in v) return txt(v.result); if ("richText" in v) return v.richText.map((r: any) => r.text).join(""); if ("text" in v) return String(v.text); }
  return String(v).trim();
};
const num = (v: any): number | null => {
  if (v == null || v === "") return null;
  if (typeof v === "object" && "result" in v) v = v.result;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

export async function analisarPlanilha(buf: Buffer | ArrayBuffer): Promise<AnalisePlanilha> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  const out: AnalisePlanilha = { layout: "desconhecido", abasLidas: [], produtos: [], grupos: [], tamanhos: [], lojas: [], avisos: [], totalPecas: 0, totalValor: 0 };
  const porRef = new Map<string, ProdutoLido>();
  const tams = new Set<string>();

  for (const ws of wb.worksheets) {
    if (!/^G\d+$/i.test(ws.name.trim())) continue;
    // linha do cabeçalho: a que tem REFERENCIA / CHAVE / PRODUTO nas primeiras 15
    let hr = 0; const col: Record<string, number> = {}; const tcols: { c: number; t: string }[] = [];
    for (let r = 1; r <= 15 && !hr; r++) {
      const row = ws.getRow(r); const hs: Record<string, number> = {};
      row.eachCell({ includeEmpty: false }, (cell, c) => { hs[norm(txt(cell.value))] = c; });
      if (hs["REFERENCIA"] || hs["CHAVE"] || hs["PRODUTO"]) { hr = r; Object.assign(col, hs); }
    }
    if (!hr) { out.avisos.push(`Aba ${ws.name}: não achei a linha de cabeçalho.`); continue; }
    const lerTamanhos = (rowN: number) => {
      const lista: { c: number; t: string }[] = [];
      ws.getRow(rowN).eachCell({ includeEmpty: false }, (cell, c) => { const h = norm(txt(cell.value)); if (TAM.test(h)) lista.push({ c, t: h === "UN" || h === "UNICO" ? "U" : h }); });
      return lista;
    };
    tcols.push(...lerTamanhos(hr));
    const cRef = col["REFERENCIA"] ?? col["CHAVE"] ?? col["PRODUTO"];
    const cDesc = col["DESCRICAO"], cCor = col["COR"], cGrp = col["GRUPO"], cCusto = col["CUSTO"], cPdv = col["PDV"] ?? col["PRECO"];
    const cQtde = col["QTDE"] ?? col["TOTAL"];
    const grupo = ws.name.trim().toUpperCase();
    out.abasLidas.push(ws.name); if (!out.grupos.includes(grupo)) out.grupos.push(grupo);
    let vazias = 0;
    for (let r = hr + 1; r <= ws.rowCount && vazias < 12; r++) {
      const row = ws.getRow(r); const ref = txt(row.getCell(cRef).value);
      // cabeçalho repetido no meio da aba (bloco de outra categoria, ex.: bonés com coluna UN): relê os tamanhos
      if (norm(ref) === norm(txt(ws.getRow(hr).getCell(cRef).value))) { tcols.length = 0; tcols.push(...lerTamanhos(r)); vazias = 0; continue; }
      if (!ref || /^total/i.test(ref)) { vazias++; continue; }
      vazias = 0;
      const q: Record<string, number> = {};
      for (const { c, t } of tcols) { const n = num(row.getCell(c).value); if (n && n > 0) { q[t] = (q[t] ?? 0) + n; tams.add(t); } }
      if (!tcols.length && cQtde) { const n = num(row.getCell(cQtde).value); if (n && n > 0) { const g = col["GRADE"] ? txt(row.getCell(col["GRADE"]).value) : "U"; q[g || "U"] = n; tams.add(g || "U"); } }
      let p = porRef.get(ref);
      if (!p) {
        p = { ref, descricao: cDesc ? txt(row.getCell(cDesc).value) || null : null, cor: cCor ? txt(row.getCell(cCor).value) || null : null,
          grupoProduto: cGrp ? txt(row.getCell(cGrp).value) || null : null, custo: cCusto ? num(row.getCell(cCusto).value) : null,
          pdv: cPdv ? num(row.getCell(cPdv).value) : null, extras: {}, qtd: {} };
        if (col["CHAVE"] && col["PRODUTO"] && cRef === col["CHAVE"]) p.extras.produto = txt(row.getCell(col["PRODUTO"]).value);
        porRef.set(ref, p);
      }
      if (Object.keys(q).length) p.qtd[grupo] = q;
    }
  }
  if (out.abasLidas.length) out.layout = "abas-grupo";
  out.produtos = [...porRef.values()];
  out.tamanhos = [...tams];
  for (const p of out.produtos) for (const g of Object.values(p.qtd)) {
    const pc = Object.values(g).reduce((a, b) => a + b, 0); out.totalPecas += pc; out.totalValor += pc * (p.custo ?? 0);
  }
  // lojas: aba RESUMIDO (coluna LOJA, e GRUPO quando vier preenchido)
  const rs = wb.worksheets.find((w) => /^RESUMIDO$/i.test(w.name.trim()));
  if (rs) {
    let hr = 0, cl = 0, cg = 0, cge = 0, ccn = 0;
    for (let r = 1; r <= 6 && !hr; r++) rs.getRow(r).eachCell((cell, c) => { const h = norm(txt(cell.value)); if (h === "LOJA") { hr = r; cl = c; } });
    if (hr) {
      rs.getRow(hr).eachCell((cell, c) => { const h = norm(txt(cell.value)); if (h === "GESTOR") cge = c; if (h === "CNPJ") ccn = c; if (h === "GRUPO") cg = c; });
      for (let r = hr + 1; r <= rs.rowCount; r++) {
        const cod = txt(rs.getRow(r).getCell(cl).value); if (!cod) continue;
        const g = cg ? norm(txt(rs.getRow(r).getCell(cg).value)) : "";
        out.lojas.push({ codigo: cod, cnpj: ccn ? (txt(rs.getRow(r).getCell(ccn).value).replace(/\D/g, "").padStart(14, "0") || null) : null, gestor: cge ? txt(rs.getRow(r).getCell(cge).value) || null : null, grupo: /^G\d+$/.test(g) ? g : null });
      }
    }
  }
  if (!out.produtos.length) out.avisos.push("Nenhum produto reconhecido neste layout. Será preciso o assistente de colunas.");
  return out;
}
