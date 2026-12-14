/**
 * Leitura da "base compacta" de produtos (gerada no PC do Hugo a partir das exportações do DBSleek e
 * enviada ao Supabase Storage em pedaços .db.gz — ver pasta _ferramenta). Não usa o Postgres do app.
 *
 *   catalogo.json            lista dos pedaços + "atualizado_em"
 *   fixo.db.gz               produtos, variações, estoque, lojas e dimensões (d_*)
 *   mes/<Tipo>_<AAAA-MM>.db.gz   movimentos de um mês (Vendas, Entradas, Transferencias, ...)
 *
 * Os pedaços são baixados sob demanda para a pasta temporária do servidor (cache; some quando o
 * Render reinicia) e abertos com sql.js (SQLite em WebAssembly) em memória.
 *
 * Variáveis de ambiente: SUPABASE_BASE_URL, SUPABASE_BASE_KEY (chave secreta, só no servidor),
 * SUPABASE_BASE_BUCKET (opcional, padrão "base").
 */
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import initSqlJs from "sql.js";

/**
 * SQLite em WebAssembly (sql.js), sem módulo nativo: o better-sqlite3 deu "Segmentation fault" no Render
 * e derrubava o servidor. O pedaço inteiro é carregado em memória (fixo ≈ 40 MB; mês de vendas até ≈ 65 MB).
 */
class Banco {
  constructor(private d: any) {}
  private exec(sql: string, args: any[]): any[] {
    const st = this.d.prepare(sql);
    try {
      if (args.length) st.bind(args);
      const out: any[] = [];
      while (st.step()) out.push(st.getAsObject());
      return out;
    } finally {
      st.free();
    }
  }
  prepare(sql: string) {
    return { all: (...a: any[]) => this.exec(sql, a), get: (...a: any[]) => this.exec(sql, a)[0] };
  }
  close() { try { this.d.close(); } catch { /* já fechado */ } }
}
let sqlPronto: Promise<any> | null = null;
const sql = () =>
  (sqlPronto ??= initSqlJs({ locateFile: (f: string) => path.join(process.cwd(), "node_modules", "sql.js", "dist", f) }));
const MAX_MESES_ABERTOS = 2;

export const REDES: Record<string, number> = { MULTI: 2, FLUMINENSE: 9, FUTTEBOL: 14 };
const REDE_NOME: Record<number, string> = { 2: "MULTI", 9: "FLUMINENSE", 14: "FUTTEBOL" };

interface Pedaco {
  caminho: string;
  bytes: number;
  tipo?: string; // venda_item | entrada_item | transferencia | avulso | remanejamento
  mes?: string; // AAAA-MM
  linhas?: number;
}
export interface Catalogo {
  atualizado_em: string | null;
  gerado_em: string;
  fixo: Pedaco | null;
  meses: Pedaco[];
}

const PASTA = path.join(os.tmpdir(), "resumido-base");
const EPOCA_MS = 86_400_000;

function cfg() {
  const url = process.env.SUPABASE_BASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_BASE_KEY;
  if (!url || !key) throw new Error("Base de produtos não configurada (SUPABASE_BASE_URL / SUPABASE_BASE_KEY).");
  return { url, key, bucket: process.env.SUPABASE_BASE_BUCKET || "base" };
}

async function baixarSupabase(caminho: string): Promise<Response> {
  const { url, key, bucket } = cfg();
  const alvo = `${url}/storage/v1/object/authenticated/${bucket}/${caminho}`;
  let r = await fetch(alvo, { headers: { apikey: key }, cache: "no-store" });
  if ([400, 401, 403].includes(r.status)) {
    r = await fetch(alvo, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" });
  }
  if (!r.ok) throw new Error(`Supabase: ${caminho} respondeu HTTP ${r.status}`);
  return r;
}

// ---------------------------------------------------------------- catálogo e cache de pedaços
let catCache: { em: number; valor: Catalogo } | null = null;
const TTL_CATALOGO_MS = 60_000;

export async function catalogo(): Promise<Catalogo> {
  if (catCache && Date.now() - catCache.em < TTL_CATALOGO_MS) return catCache.valor;
  try {
    const r = await baixarSupabase("catalogo.json");
    const valor = (await r.json()) as Catalogo;
    catCache = { em: Date.now(), valor };
    return valor;
  } catch (e) {
    if (catCache) return catCache.valor; // Supabase fora do ar: segue com o último conhecido
    throw e;
  }
}

const abertos = new Map<string, Banco>();
const baixando = new Map<string, Promise<string>>();

function nomeLocal(p: Pedaco) {
  return path.join(PASTA, p.caminho.replace(/\//g, "__").replace(/\.db\.gz$/, "") + `.${p.bytes}.db`);
}

function limparVersoesAntigas(p: Pedaco, atual: string) {
  const prefixo = p.caminho.replace(/\//g, "__").replace(/\.db\.gz$/, "") + ".";
  for (const f of fs.readdirSync(PASTA)) {
    const cheio = path.join(PASTA, f);
    if (f.startsWith(prefixo) && cheio !== atual && /^\d+\.db$/.test(f.slice(prefixo.length))) {
      abertos.get(cheio)?.close();
      abertos.delete(cheio);
      try { fs.unlinkSync(cheio); } catch { /* em uso: fica para a próxima */ }
    }
  }
}

async function garantir(p: Pedaco): Promise<string> {
  const destino = nomeLocal(p);
  if (fs.existsSync(destino)) return destino;
  let tarefa = baixando.get(destino);
  if (!tarefa) {
    tarefa = (async () => {
      fs.mkdirSync(PASTA, { recursive: true });
      const r = await baixarSupabase(p.caminho);
      const tmp = destino + ".parcial";
      await pipeline(Readable.fromWeb(r.body as any), zlib.createGunzip(), fs.createWriteStream(tmp));
      fs.renameSync(tmp, destino);
      limparVersoesAntigas(p, destino);
      return destino;
    })().finally(() => baixando.delete(destino));
    baixando.set(destino, tarefa);
  }
  return tarefa;
}

async function abrir(p: Pedaco): Promise<Banco> {
  const arq = await garantir(p);
  let db = abertos.get(arq);
  if (db) { abertos.delete(arq); abertos.set(arq, db); return db; } // renova a posição (mais recente por último)
  const SQL = await sql();
  db = new Banco(new SQL.Database(fs.readFileSync(arq)));
  abertos.set(arq, db);
  // memória do plano grátis é pequena: mantém o fixo e só os últimos meses abertos
  const meses = [...abertos.keys()].filter((k) => k.includes("mes__"));
  while (meses.length > MAX_MESES_ABERTOS) {
    const velho = meses.shift()!;
    abertos.get(velho)?.close();
    abertos.delete(velho);
  }
  return db;
}

async function fixo(): Promise<{ db: Banco; cat: Catalogo }> {
  const cat = await catalogo();
  if (!cat.fixo) throw new Error("A base ainda não foi enviada (catálogo sem parte fixa).");
  return { db: await abrir(cat.fixo), cat };
}

// ---------------------------------------------------------------- lojas somadas
/** Lojas que viram uma só na tela (tudo somado). Regras do Hugo (14/12/2026):
 *  - GAVEA FLA + ADIDAS FLA → ADIDAS FLA
 *  - FLA2 ECOMM → FLA ECOMM; ECOMM2 FLU → ECOMM FLU
 *  - "NAOUSAR" (e "INATIVA" que vem junto) no nome: soma na loja sem isso (NOR 55 NAOUSAR → NOR 55)
 *  - NOR FLA e NOR2 FLA continuam separadas. */
const LOJAS_JUNTAS: Record<string, string> = {
  "GAVEA FLA": "ADIDAS FLA",
  "FLA2 ECOMM": "FLA ECOMM",
  "ECOMM2 FLU": "ECOMM FLU",
};
export function lojaCanonica(nome: string): string {
  let n = nome.replace(/\s+/g, " ").trim();
  if (/\bNAOUSAR\b/.test(n)) n = n.replace(/\bNAOUSAR\b/, "").replace(/\bINATIVA\b/, "").replace(/\s+/g, " ").trim();
  return LOJAS_JUNTAS[n] ?? n;
}

// ---------------------------------------------------------------- datas e formatos
const diaDe = (iso: string) => Math.floor(Date.parse(iso + "T00:00:00Z") / EPOCA_MS);
const isoDe = (dia: number) => new Date(dia * EPOCA_MS).toISOString().slice(0, 10);
const reais = (c: number | null) => (c == null ? null : c / 100);

/** Boleta é gravada como int('1' + boleta) para não perder zeros à esquerda. Lida como TEXTO (CAST no SQL) porque
 *  17 caracteres + o '1' passam de 2^53 e o número do JS perderia dígitos. */
const boletaTexto = (t: string | null) => (t == null ? null : t.slice(1));

export function intervalo(p: { dias?: number; ini?: string; fim?: string }): { ini: number; fim: number } {
  const hoje = Math.floor(Date.now() / EPOCA_MS);
  if (p.ini && p.fim) return { ini: diaDe(p.ini), fim: diaDe(p.fim) };
  return { ini: hoje - ((p.dias ?? 30) - 1), fim: hoje };
}

const mesesDoIntervalo = (cat: Catalogo, tipo: string, ini: number, fim: number) => {
  const a = isoDe(ini).slice(0, 7);
  const b = isoDe(fim).slice(0, 7);
  return cat.meses.filter((m) => m.tipo === tipo && m.mes! >= a && m.mes! <= b);
};

// ---------------------------------------------------------------- busca
const DIMS = ["colecao", "fornecedor", "grupo", "subgrupo", "linha", "modelo"] as const;
export type CampoFiltro = (typeof DIMS)[number];
export const CAMPOS_FILTRO: readonly string[] = DIMS;

export interface BuscaParams {
  q?: string;
  filtros?: Partial<Record<CampoFiltro, string>>;
  /** chaves "redeId:código" vindas do filtro de data (banco do app) */
  chaves?: string[];
  limite?: number;
}

export async function filtrosOpcoes(campo: string) {
  if (!(DIMS as readonly string[]).includes(campo)) throw new Error("Filtro desconhecido.");
  const { db } = await fixo();
  return db
    .prepare(
      `SELECT d.nome AS nome, COUNT(*) AS produtos FROM produto p JOIN d_${campo} d ON d.id = p.${campo}_id
       GROUP BY d.id ORDER BY d.nome`,
    )
    .all() as { nome: string; produtos: number }[];
}

export async function buscar(params: BuscaParams) {
  const { db, cat } = await fixo();
  const onde: string[] = [];
  const val: any[] = [];

  const q = (params.q ?? "").trim();
  if (q) {
    // código de barras / EAN exatos, referência exata ou todas as palavras na descrição / ref. do fornecedor
    const ehNumero = /^\d{4,}$/.test(q);
    const partes: string[] = [];
    if (ehNumero) {
      partes.push("(p.ref = ?)");
      val.push(q);
      partes.push(
        "EXISTS (SELECT 1 FROM variacao v WHERE v.ref = p.ref AND v.rede_id = p.rede_id AND (v.codigo_barra = ? OR v.ean = ?))",
      );
      val.push(q, q);
    }
    const palavras = q.split(/\s+/).filter(Boolean);
    partes.push(
      "(" +
        palavras.map(() => "(p.descricao LIKE ? OR p.ref_fornecedor LIKE ?)").join(" AND ") +
        ")",
    );
    for (const w of palavras) val.push(`%${w}%`, `%${w}%`);
    onde.push("(" + partes.join(" OR ") + ")");
  }

  for (const campo of DIMS) {
    const v = params.filtros?.[campo];
    if (v) {
      onde.push(`p.${campo}_id = (SELECT id FROM d_${campo} WHERE nome = ?)`);
      val.push(v);
    }
  }

  if (params.chaves) {
    const redeDim = new Map<string, number>(
      (db.prepare("SELECT nome, id FROM d_rede").all() as { nome: string; id: number }[]).map((r) => [r.nome, r.id]),
    );
    const lista: string[] = [];
    for (const k of params.chaves) {
      const i = k.indexOf(":");
      const nome = REDE_NOME[Number(k.slice(0, i))];
      const dim = nome ? redeDim.get(nome) : undefined;
      if (dim != null) lista.push(`${dim}|${k.slice(i + 1)}`);
    }
    onde.push("(p.rede_id || '|' || p.ref) IN (SELECT value FROM json_each(?))");
    val.push(JSON.stringify(lista));
  }

  const limite = Math.min(params.limite ?? 60, 200);
  const sql = `
    SELECT p.ref, p.descricao, p.ref_fornecedor AS refFornecedor, r.nome AS rede,
           f.nome AS fornecedor, c.nome AS colecao, g.nome AS grupo, m.nome AS modelo,
           p.preco_varejo AS preco, p.custo_total AS custo, p.tem_foto AS temFoto, p.ativo,
           (SELECT COALESCE(SUM(e.qtd), 0) FROM variacao v JOIN estoque e ON e.variacao_id = v.id
             WHERE v.ref = p.ref AND v.rede_id = p.rede_id) AS estoque
      FROM produto p
      LEFT JOIN d_rede r ON r.id = p.rede_id
      LEFT JOIN d_fornecedor f ON f.id = p.fornecedor_id
      LEFT JOIN d_colecao c ON c.id = p.colecao_id
      LEFT JOIN d_grupo g ON g.id = p.grupo_id
      LEFT JOIN d_modelo m ON m.id = p.modelo_id
     ${onde.length ? "WHERE " + onde.join(" AND ") : ""}
     ORDER BY estoque DESC, p.descricao
     LIMIT ${limite + 1}`;
  const linhas = db.prepare(sql).all(...val) as any[];
  const temMais = linhas.length > limite;
  const itens = linhas.slice(0, limite).map((x) => ({
    ...x,
    chave: `${REDES[x.rede] ?? ""}:${x.ref}`,
    preco: reais(x.preco),
    custo: reais(x.custo),
  }));
  return { atualizadoEm: cat.atualizado_em, temMais, itens };
}

// ---------------------------------------------------------------- detalhe de um produto
async function contexto(redeNome: string, ref: string) {
  const { db, cat } = await fixo();
  const rede = db.prepare("SELECT id FROM d_rede WHERE nome = ?").get(redeNome) as { id: number } | undefined;
  if (!rede) throw new Error("Rede desconhecida.");
  const variacoes = db
    .prepare(
      `SELECT v.id, v.codigo_barra AS barra, v.ean, c.nome AS cor, t.nome AS tamanho, v.preco_varejo AS preco, v.custo_total AS custo, v.ativo
         FROM variacao v LEFT JOIN d_cor c ON c.id = v.cor_id LEFT JOIN d_tamanho t ON t.id = v.tamanho_id
        WHERE v.ref = ? AND v.rede_id = ? ORDER BY c.nome, t.nome`,
    )
    .all(ref, rede.id) as any[];
  return { db, cat, redeId: rede.id, variacoes, ids: variacoes.map((v) => v.id) as number[] };
}

const marcas = (n: number) => Array(n).fill("?").join(",");

export async function detalhe(redeNome: string, ref: string, per: { dias?: number; ini?: string; fim?: string }) {
  const { db, cat, redeId, variacoes, ids } = await contexto(redeNome, ref);
  const prod = db
    .prepare(
      `SELECT p.ref, p.descricao, p.ref_fornecedor AS refFornecedor, f.nome AS fornecedor, c.nome AS colecao, g.nome AS grupo,
              sg.nome AS subgrupo, l.nome AS linha, m.nome AS modelo, p.preco_varejo AS preco, p.preco_original AS precoOriginal,
              p.preco_offrio AS precoOffrio, p.custo_bruto AS custoBruto, p.custo_total AS custo, p.tem_foto AS temFoto, p.ativo
         FROM produto p LEFT JOIN d_fornecedor f ON f.id = p.fornecedor_id LEFT JOIN d_colecao c ON c.id = p.colecao_id
         LEFT JOIN d_grupo g ON g.id = p.grupo_id LEFT JOIN d_subgrupo sg ON sg.id = p.subgrupo_id
         LEFT JOIN d_linha l ON l.id = p.linha_id LEFT JOIN d_modelo m ON m.id = p.modelo_id
        WHERE p.ref = ? AND p.rede_id = ?`,
    )
    .get(ref, redeId) as any;
  if (!prod) throw new Error("Produto não encontrado na base.");

  const { ini, fim } = intervalo(per);
  const lojas = new Map<string, any>();
  const nomeLoja = new Map<number, string>(
    (db.prepare("SELECT id, nome FROM loja").all() as { id: number; nome: string }[]).map((l) => [l.id, lojaCanonica(l.nome)]),
  );
  const linha = (id: number) => {
    const nome = nomeLoja.get(id) ?? String(id);
    let x = lojas.get(nome);
    if (!x) lojas.set(nome, (x = { loja: nome, estoque: 0, venda: 0, vendaValor: 0, compra: 0, transf: 0, porTamanho: {} as Record<string, number> }));
    return x;
  };

  if (ids.length) {
    const tamDe = new Map<number, string>(variacoes.map((v) => [v.id, v.tamanho ?? "-"]));
    for (const e of db
      .prepare(`SELECT variacao_id AS v, loja_id AS l, qtd FROM estoque WHERE variacao_id IN (${marcas(ids.length)}) AND qtd <> 0`)
      .all(...ids) as any[]) {
      const x = linha(e.l);
      x.estoque += e.qtd;
      const t = tamDe.get(e.v)!;
      x.porTamanho[t] = (x.porTamanho[t] ?? 0) + e.qtd;
    }
    for (const m of mesesDoIntervalo(cat, "venda_item", ini, fim)) {
      const mdb = await abrir(m);
      for (const r of mdb
        .prepare(`SELECT loja_id AS l, SUM(qtd) AS q, SUM(valor) AS v FROM venda_item WHERE variacao_id IN (${marcas(ids.length)}) AND data BETWEEN ? AND ? GROUP BY loja_id`)
        .all(...ids, ini, fim) as any[]) {
        const x = linha(r.l);
        x.venda += r.q;
        x.vendaValor += r.v;
      }
    }
    for (const m of mesesDoIntervalo(cat, "entrada_item", ini, fim)) {
      const mdb = await abrir(m);
      for (const r of mdb
        .prepare(`SELECT loja_id AS l, SUM(qtd) AS q FROM entrada_item WHERE variacao_id IN (${marcas(ids.length)}) AND data_entrada BETWEEN ? AND ? GROUP BY loja_id`)
        .all(...ids, ini, fim) as any[]) linha(r.l).compra += r.q;
    }
    for (const m of mesesDoIntervalo(cat, "transferencia", ini, fim)) {
      const mdb = await abrir(m);
      for (const r of mdb
        .prepare(`SELECT destino_id AS l, SUM(qtd) AS q FROM transferencia WHERE variacao_id IN (${marcas(ids.length)}) AND data BETWEEN ? AND ? GROUP BY destino_id`)
        .all(...ids, ini, fim) as any[]) linha(r.l).transf += r.q;
      for (const r of mdb
        .prepare(`SELECT origem_id AS l, SUM(qtd) AS q FROM transferencia WHERE variacao_id IN (${marcas(ids.length)}) AND data BETWEEN ? AND ? GROUP BY origem_id`)
        .all(...ids, ini, fim) as any[]) linha(r.l).transf -= r.q;
    }
  }

  const tamanhos = Array.from(new Set(variacoes.map((v) => v.tamanho ?? "-")));
  const lista = Array.from(lojas.values())
    .filter((l) => l.estoque || l.venda || l.compra || l.transf)
    .map((l) => ({ ...l, vendaValor: reais(l.vendaValor) }));
  return {
    atualizadoEm: cat.atualizado_em,
    periodo: { ini: isoDe(ini), fim: isoDe(fim) },
    produto: { ...prod, rede: redeNome, preco: reais(prod.preco), precoOriginal: reais(prod.precoOriginal), precoOffrio: reais(prod.precoOffrio), custoBruto: reais(prod.custoBruto), custo: reais(prod.custo) },
    tamanhos,
    variacoes: variacoes.map((v) => ({ ...v, preco: reais(v.preco), custo: reais(v.custo) })),
    lojas: lista,
    totais: lista.reduce((t, l) => ({ estoque: t.estoque + l.estoque, venda: t.venda + l.venda, compra: t.compra + l.compra, transf: t.transf + l.transf }), { estoque: 0, venda: 0, compra: 0, transf: 0 }),
  };
}

// ---------------------------------------------------------------- linhas (ao tocar num número)
export type TipoLinha = "venda" | "compra" | "transf";

export async function linhasDetalhe(redeNome: string, ref: string, tipo: TipoLinha, lojaNome: string | null, per: { dias?: number; ini?: string; fim?: string }) {
  const { db, cat, variacoes, ids } = await contexto(redeNome, ref);
  const { ini, fim } = intervalo(per);
  if (!ids.length) return { linhas: [] as any[] };
  const v = new Map<number, any>(variacoes.map((x) => [x.id, x]));
  const dim = (t: string) => new Map<number, string>((db.prepare(`SELECT id, nome FROM ${t}`).all() as any[]).map((r) => [r.id, r.nome]));
  const lojas = new Map<number, string>((db.prepare("SELECT id, nome FROM loja").all() as any[]).map((r) => [r.id, lojaCanonica(r.nome)]));
  // ids de todas as lojas somadas sob o mesmo nome
  const lojaIds = lojaNome == null ? null : [...lojas.entries()].filter(([, n]) => n === lojaNome).map(([i]) => i);
  if (lojaIds && !lojaIds.length) return { linhas: [] as any[] };
  const out: any[] = [];

  if (tipo === "venda") {
    const vendedores = dim("d_vendedor");
    for (const m of mesesDoIntervalo(cat, "venda_item", ini, fim)) {
      const mdb = await abrir(m);
      const sql = `SELECT data, loja_id AS l, CAST(boleta AS TEXT) AS boleta, variacao_id AS v, qtd, valor, desconto, vendedor_id AS vd FROM venda_item
                    WHERE variacao_id IN (${marcas(ids.length)}) AND data BETWEEN ? AND ? ${lojaIds ? `AND loja_id IN (${marcas(lojaIds.length)})` : ""} ORDER BY data DESC`;
      for (const r of mdb.prepare(sql).all(...ids, ini, fim, ...(lojaIds ?? [])) as any[])
        out.push({ data: isoDe(r.data), loja: lojas.get(r.l), boleta: boletaTexto(r.boleta), vendedor: vendedores.get(r.vd) ?? null, cor: v.get(r.v)?.cor, tamanho: v.get(r.v)?.tamanho, qtd: r.qtd, valor: reais(r.valor), desconto: reais(r.desconto) });
    }
  } else if (tipo === "compra") {
    const fornecedores = dim("d_fornecedor");
    for (const m of mesesDoIntervalo(cat, "entrada_item", ini, fim)) {
      const mdb = await abrir(m);
      const sql = `SELECT data_entrada AS data, loja_id AS l, variacao_id AS v, qtd, custo_total AS custo, nota, fornecedor_id AS f FROM entrada_item
                    WHERE variacao_id IN (${marcas(ids.length)}) AND data_entrada BETWEEN ? AND ? ${lojaIds ? `AND loja_id IN (${marcas(lojaIds.length)})` : ""} ORDER BY data DESC`;
      for (const r of mdb.prepare(sql).all(...ids, ini, fim, ...(lojaIds ?? [])) as any[])
        out.push({ data: isoDe(r.data), loja: lojas.get(r.l), nota: r.nota, fornecedor: fornecedores.get(r.f) ?? null, cor: v.get(r.v)?.cor, tamanho: v.get(r.v)?.tamanho, qtd: r.qtd, custo: reais(r.custo) });
    }
  } else {
    const motivos = dim("d_motivo");
    for (const m of mesesDoIntervalo(cat, "transferencia", ini, fim)) {
      const mdb = await abrir(m);
      const sql = `SELECT data, origem_id AS o, destino_id AS d, variacao_id AS v, qtd, motivo_id AS mo, doc FROM transferencia
                    WHERE variacao_id IN (${marcas(ids.length)}) AND data BETWEEN ? AND ? ${lojaIds ? `AND (origem_id IN (${marcas(lojaIds.length)}) OR destino_id IN (${marcas(lojaIds.length)}))` : ""} ORDER BY data DESC`;
      for (const r of mdb.prepare(sql).all(...ids, ini, fim, ...(lojaIds ? [...lojaIds, ...lojaIds] : [])) as any[])
        out.push({ data: isoDe(r.data), origem: lojas.get(r.o), destino: lojas.get(r.d), motivo: motivos.get(r.mo) ?? null, doc: r.doc, cor: v.get(r.v)?.cor, tamanho: v.get(r.v)?.tamanho, qtd: r.qtd });
    }
  }
  out.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  return { linhas: out.slice(0, 2000), truncado: out.length > 2000 };
}
