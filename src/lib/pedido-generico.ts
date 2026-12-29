/**
 * Importador genérico de pedidos: lê QUALQUER planilha a partir de uma "receita"
 * (aba, formato, linha do cabeçalho e colunas) escolhida/confirmada pelo usuário.
 * Colunas e linhas da receita são numeradas a partir de 1 (A = 1).
 */
import ExcelJS from "exceljs";
import type { ProdutoAdidas } from "@/lib/pedido-adidas";

export type Formato = "lojas_colunas" | "loja_linha" | "tamanhos_colunas";
export type CampoCol = "ref" | "descricao" | "cor" | "tipo" | "tamanho" | "loja" | "qtd" | "custo" | "pdv";
export interface Receita {
  aba: string; formato: Formato; linhaCab: number;
  col: Partial<Record<CampoCol, number>>;
  de?: number; ate?: number;      // faixa de colunas: lojas (lojas_colunas) ou tamanhos (tamanhos_colunas)
  ignorar?: number[];             // colunas da faixa que não devem ser lidas
}
export interface AbaLida { nome: string; rows: any[][]; ncol: number }
export interface LeituraGenerica {
  lojas: { loja: string; produtos: ProdutoAdidas[]; pecas: number; valor: number }[];
  pecas: number; valor: number; produtos: number; avisos: string[];
}

const LIM_COL = 60, LIM_LIN = 20000;
const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

function valor(v: any): any {
  if (v == null) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("result" in v) return valor(v.result);
    if ("richText" in v) return v.richText.map((r: any) => r.text).join("").trim() || null;
    if ("text" in v) return String(v.text).trim() || null;
    if ("error" in v) return null;
  }
  if (typeof v === "string") return v.trim() || null;
  return v;
}
const txt = (v: any) => (v == null ? "" : String(v).trim());
const num = (v: any): number | null => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[R$\s]/g, "");
  const n = s.includes(",") ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s);
  return Number.isFinite(n) ? n : null;
};

export async function abrirPlanilha(buf: Buffer | ArrayBuffer): Promise<AbaLida[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  return wb.worksheets.filter((ws) => ws.state === "visible").map((ws) => {
    const nl = Math.min(ws.rowCount, LIM_LIN), nc = Math.min(ws.columnCount, LIM_COL);
    const rows: any[][] = [];
    for (let r = 1; r <= nl; r++) { const row = ws.getRow(r); const a: any[] = []; for (let c = 1; c <= nc; c++) a.push(valor(row.getCell(c).value)); rows.push(a); }
    return { nome: ws.name, rows, ncol: nc };
  });
}

/** Lê os dados da aba conforme a receita. */
export function lerComReceita(aba: AbaLida, rc: Receita): LeituraGenerica {
  const avisos: string[] = [];
  const rows = aba.rows; const cab = rows[rc.linhaCab - 1] ?? [];
  const ign = new Set(rc.ignorar ?? []);
  const C = rc.col;
  const cel = (r: any[], c?: number) => (c ? r[c - 1] : undefined);
  type Reg = { loja: string; ref: string; cor: string; desc: string; tipo: string; tam: string; qtd: number; custo: number | null; pdv: number | null };
  const regs: Reg[] = [];
  let ultRef = "", ultDesc = "", ultCor = "";
  for (let i = rc.linhaCab; i < rows.length; i++) {
    const r = rows[i];
    let ref = txt(cel(r, C.ref)); let desc = txt(cel(r, C.descricao)); let cor = txt(cel(r, C.cor));
    const tipo = txt(cel(r, C.tipo));
    if (/^(sub)?total\b/i.test(ref) || /^(sub)?total\b/i.test(desc)) continue;
    if (rc.formato === "lojas_colunas" && C.tamanho && !txt(cel(r, C.tamanho))) continue; // subtotais não têm tamanho
    if (!ref && (rc.formato === "lojas_colunas") && ultRef) { ref = ultRef; desc = desc || ultDesc; cor = cor || ultCor; } // célula mesclada
    if (!ref) continue;
    ultRef = ref; ultDesc = desc || ultDesc; ultCor = cor || ultCor;
    const custo = num(cel(r, C.custo)), pdv = num(cel(r, C.pdv));
    const base = { ref, cor, desc, tipo, custo, pdv };
    if (rc.formato === "lojas_colunas") {
      const tam = txt(cel(r, C.tamanho)) || "U";
      for (let c = rc.de ?? 0; c <= (rc.ate ?? 0); c++) {
        if (ign.has(c)) continue; const loja = txt(cab[c - 1]).toUpperCase(); if (!loja) continue;
        const q = num(r[c - 1]); if (q && q > 0) regs.push({ ...base, loja, tam, qtd: q });
      }
    } else if (rc.formato === "loja_linha") {
      const loja = txt(cel(r, C.loja)).toUpperCase(); const q = num(cel(r, C.qtd)); if (!loja || !q || q <= 0) continue;
      regs.push({ ...base, loja, tam: txt(cel(r, C.tamanho)) || "U", qtd: q });
    } else {
      const loja = txt(cel(r, C.loja)).toUpperCase(); if (!loja) continue;
      for (let c = rc.de ?? 0; c <= (rc.ate ?? 0); c++) {
        if (ign.has(c)) continue; const tam = txt(cab[c - 1]); if (!tam) continue;
        const q = num(r[c - 1]); if (q && q > 0) regs.push({ ...base, loja, tam, qtd: q });
      }
    }
  }
  // mesma referência com cores diferentes vira produtos diferentes
  const cores = new Map<string, Set<string>>();
  for (const g of regs) (cores.get(g.ref) ?? cores.set(g.ref, new Set()).get(g.ref)!).add(g.cor);
  const chave = (g: Reg) => ((cores.get(g.ref)?.size ?? 0) > 1 && g.cor ? `${g.ref} ${g.cor}` : g.ref);
  const info = new Map<string, { desc: string; cor: string; tipo: string; custo: number | null; pdv: number | null }>();
  for (const g of regs) {
    const k = chave(g); const x = info.get(k) ?? { desc: "", cor: "", tipo: "", custo: null, pdv: null };
    info.set(k, { desc: x.desc || g.desc, cor: x.cor || g.cor, tipo: x.tipo || g.tipo, custo: x.custo ?? g.custo, pdv: x.pdv ?? g.pdv });
  }
  const porLoja = new Map<string, Map<string, ProdutoAdidas>>();
  for (const g of regs) {
    const k = chave(g); const i = info.get(k)!;
    const m = porLoja.get(g.loja) ?? porLoja.set(g.loja, new Map()).get(g.loja)!;
    const p = m.get(k) ?? { ref: k, descricao: i.desc || null, cor: i.cor || null, grupoProduto: i.tipo || null, custo: i.custo, pdv: i.pdv, extras: { eans: {} }, tamanhos: {} };
    p.tamanhos[g.tam] = (p.tamanhos[g.tam] ?? 0) + g.qtd; m.set(k, p);
  }
  const lojas = [...porLoja.entries()].map(([loja, m]) => {
    const produtos = [...m.values()];
    const pecas = produtos.reduce((a, p) => a + Object.values(p.tamanhos).reduce((x, y) => x + y, 0), 0);
    const valor = produtos.reduce((a, p) => a + (p.custo ?? 0) * Object.values(p.tamanhos).reduce((x, y) => x + y, 0), 0);
    return { loja, produtos, pecas, valor: Math.round(valor * 100) / 100 };
  }).sort((a, b) => a.loja.localeCompare(b.loja, "pt-BR", { numeric: true }));
  if (!lojas.length) avisos.push("Não encontrei nenhuma quantidade com essa configuração. Confira a linha do cabeçalho e as colunas.");
  if (info.size && ![...info.values()].some((x) => x.custo != null)) avisos.push("Nenhum custo foi lido (coluna de custo não definida ou vazia).");
  return { lojas, pecas: lojas.reduce((a, l) => a + l.pecas, 0), valor: Math.round(lojas.reduce((a, l) => a + l.valor, 0) * 100) / 100, produtos: info.size, avisos };
}

// ---------- palpite automático ----------
const TIER1: [CampoCol | "total", RegExp][] = [
  ["total", /^(sub)?total|^valor\b|^vl\b/i],
  ["loja", /^(loja|store)\b/i], ["ref", /^(material|refer|ref\b|chave|c[oó]d(igo)?\b|artigo|article|sku)/i],
  ["descricao", /descri|^produto$|^nome\b|^name\b/i], ["cor", /^(cor|color|colour)\b/i], ["tamanho", /^(tam\b|tamanho|grade|grid|size)/i],
  ["qtd", /^(qtd|qtde|quant|qty|pe[cç]as|order quantity)/i], ["custo", /^custo\b|^cost\b|^pb\b|pre[cç]o de compra/i], ["pdv", /pdv|varejo|retail|venda unit/i],
  ["tipo", /^(tipo|categoria|grupo)\b/i],
];
const TAM_RX = /^(RN|[234]?XS|PP|P|M|G|GG|XG|EG|XL|[234]XL|XXL|S|L|U|UN|\d{2}|\d{1,2}-\d{1,2}A?|\d{3,4}A?)$/i;

function classificar(cab: any[]): Partial<Record<CampoCol | "total", number>> {
  const out: Partial<Record<CampoCol | "total", number>> = {};
  cab.forEach((v, i) => {
    const t = norm(v); if (!t) return;
    if (/^(LOJA|STORE)\s*\d+$/.test(t)) return; // "Loja 13" = coluna de loja sem nome, não o campo Loja
    for (const [k, rx] of TIER1) if (rx.test(t) || rx.test(String(v ?? "").trim())) { if (out[k] == null) out[k] = i + 1; break; }
  });
  return out;
}

export function adivinhar(aba: AbaLida): Receita | null {
  const max = Math.min(aba.rows.length, 25);
  let melhor: { linha: number; cls: ReturnType<typeof classificar>; n: number } | null = null;
  for (let i = 0; i < max; i++) {
    const cls = classificar(aba.rows[i]); const n = Object.keys(cls).filter((k) => k !== "total").length;
    if (cls.ref && (cls.tamanho || cls.qtd || cls.loja) && n >= 3 && (!melhor || n > melhor.n)) melhor = { linha: i + 1, cls, n };
  }
  const cab = melhor ? aba.rows[melhor.linha - 1] : null;
  if (melhor && cab) {
    const { cls } = melhor; const col: Receita["col"] = {}; (["ref", "descricao", "cor", "tipo", "tamanho", "loja", "qtd", "custo", "pdv"] as CampoCol[]).forEach((k) => { if (cls[k]) col[k] = cls[k]; });
    if (cls.loja && cls.qtd) return { aba: aba.nome, formato: "loja_linha", linhaCab: melhor.linha, col };
    if (cls.tamanho && !cls.loja && !cls.qtd) {
      const ini = Math.max(...[cls.ref, cls.descricao, cls.cor, cls.tipo, cls.tamanho].filter(Boolean) as number[]) + 1;
      let fim = ini - 1; for (let c = ini; c <= cab.length; c++) { const t = norm(cab[c - 1]); if (!t) { if (fim >= ini) break; continue; } if (/^(SUB)?TOTAL|^CUSTO|^PDV|^VALOR/.test(t)) break; fim = c; }
      if (fim > ini) return { aba: aba.nome, formato: "lojas_colunas", linhaCab: melhor.linha, col, de: ini, ate: fim };
    }
    if (cls.loja && !cls.tamanho) {
      const cols: number[] = cab.map((v, i) => (TAM_RX.test(txt(v)) ? i + 1 : 0)).filter(Boolean);
      if (cols.length >= 2) return { aba: aba.nome, formato: "tamanhos_colunas", linhaCab: melhor.linha, col, de: Math.min(...cols), ate: Math.max(...cols) };
    }
  }
  return null;
}

/** Assinatura do cabeçalho (identifica "planilhas iguais" para reaproveitar a receita). */
export function assinatura(aba: AbaLida, linhaCab: number): string {
  return (aba.rows[linhaCab - 1] ?? []).map((v) => norm(v)).filter(Boolean).filter((t) => !/^\d+$/.test(t)).slice(0, 8).join("|");
}

/** Melhor palpite do arquivo todo: prefere o que traz custo e mais peças. */
export function melhorPalpite(abas: AbaLida[]): { receita: Receita; leitura: LeituraGenerica } | null {
  let best: { receita: Receita; leitura: LeituraGenerica; s: number } | null = null;
  for (const a of abas) {
    const r = adivinhar(a); if (!r) continue;
    const l = lerComReceita(a, r); if (!l.pecas) continue;
    const s = (r.col.custo ? 1e9 : 0) + l.pecas;
    if (!best || s > best.s) best = { receita: r, leitura: l, s };
  }
  return best ? { receita: best.receita, leitura: best.leitura } : null;
}
