"use client";

import { Esqueleto } from "@/components/Esqueleto";
import { useEffect, useMemo, useState } from "react";
import "./produtos.css";

const FILTROS = [
  ["colecao", "Coleção"], ["fornecedor", "Fornecedor"], ["grupo", "Grupo"],
  ["linha", "Linha"], ["modelo", "Modelo"], ["subgrupo", "Subgrupo"],
] as const;

interface Item { chave: string; ref: string; rede: string; descricao: string; refFornecedor: string | null; fornecedor: string | null; colecao: string | null; preco: number | null; custo: number | null; estoque: number; ativo: number }
interface LojaLinha { loja: string; estoque: number; venda: number; vendaValor: number; compra: number; transf: number; porTamanho: Record<string, number> }
interface Detalhe { atualizadoEm: string | null; periodo: { ini: string; fim: string }; produto: any; tamanhos: string[]; variacoes: any[]; lojas: LojaLinha[]; totais: { estoque: number; venda: number; compra: number; transf: number } }

const n0 = new Intl.NumberFormat("pt-BR");
const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dataBr = (iso: string) => iso.split("-").reverse().join("/");
function dh(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Ordenação por clique no cabeçalho: texto A→Z depois Z→A; número do maior para o menor depois o inverso. */
function useOrdem<T>(linhas: T[], inicial: { col: string; dir: 1 | -1 }) {
  const [o, setO] = useState(inicial);
  const ordenadas = useMemo(() => {
    const c = o.col;
    return [...linhas].sort((a: any, b: any) => {
      const x = a[c], y = b[c];
      if (typeof x === "number" || typeof y === "number") return ((x ?? 0) - (y ?? 0)) * o.dir;
      return String(x ?? "").localeCompare(String(y ?? ""), "pt-BR") * o.dir;
    });
  }, [linhas, o]);
  const alternar = (col: string, numerico: boolean) =>
    setO((p) => (p.col === col ? { col, dir: (p.dir * -1) as 1 | -1 } : { col, dir: numerico ? -1 : 1 }));
  const seta = (col: string) => (o.col === col ? (o.dir === 1 ? " ▲" : " ▼") : "");
  return { ordenadas, alternar, seta };
}

async function pegar<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? "Erro");
  return j as T;
}

export default function ProdutosPage() {
  const [q, setQ] = useState("");
  const [qAplicado, setQAplicado] = useState("");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [opcoes, setOpcoes] = useState<Record<string, { nome: string }[]>>({});
  const [itens, setItens] = useState<Item[]>([]);
  const [temMais, setTemMais] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Item | null>(null);

  useEffect(() => { const id = setTimeout(() => setQAplicado(q), 350); return () => clearTimeout(id); }, [q]);

  useEffect(() => {
    FILTROS.forEach(([c]) => pegar<{ opcoes: { nome: string }[] }>(`/api/produtos/filtros?campo=${c}`)
      .then((r) => setOpcoes((o) => ({ ...o, [c]: r.opcoes }))).catch(() => {}));
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (qAplicado) p.set("q", qAplicado);
    if (ini) p.set("dataInicial", ini);
    if (fim) p.set("dataFinal", fim);
    Object.entries(filtros).forEach(([k, v]) => v && p.set(k, v));
    let vivo = true;
    setCarregando(true); setErro(null);
    pegar<{ itens: Item[]; temMais: boolean; atualizadoEm: string | null }>(`/api/produtos?${p}`)
      .then((r) => { if (vivo) { setItens(r.itens); setTemMais(r.temMais); setAtualizadoEm(r.atualizadoEm); } })
      .catch((e) => vivo && setErro(e.message))
      .finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [qAplicado, ini, fim, filtros]);

  return (
    <div className="pr-wrap">
      <h1 style={{ margin: "0 0 12px" }}>Produtos</h1>
      <div className="pr-barra">
        <input className="pr-busca" type="search" inputMode="search" placeholder="Descrição, referência, ref. do fornecedor, EAN ou código de barras…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="pr-filtros">
        <label>Alterado ou cadastrado de<input type="date" value={ini} onChange={(e) => setIni(e.target.value)} /></label>
        <label>até<input type="date" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
        {FILTROS.map(([c, nome]) => (
          <label key={c}>{nome}
            <select value={filtros[c] ?? ""} onChange={(e) => setFiltros((f) => ({ ...f, [c]: e.target.value }))}>
              <option value="">Todos</option>
              {(opcoes[c] ?? []).map((o) => <option key={o.nome} value={o.nome}>{o.nome}</option>)}
            </select>
          </label>
        ))}
      </div>
      {erro && <div className="pr-erro">{erro}</div>}
      {carregando && <div className="pr-sub">Buscando… (a primeira consulta do dia pode demorar alguns segundos)</div>}
      <div className="pr-lista">
        {itens.map((i) => (
          <button key={i.chave + i.rede} className="pr-card" onClick={() => setAberto(i)}>
            <h3>{i.descricao}</h3>
            <div className="pr-sub">{i.ref} · {i.refFornecedor ?? "—"} · {i.fornecedor ?? "—"}</div>
            <div className="pr-linha">
              <span><span className="pr-badge">{i.rede}</span> {i.colecao ?? ""}</span>
              <span>{brl(i.preco)}</span>
            </div>
            <div className="pr-linha"><span className="pr-sub">Estoque</span><b className={i.estoque <= 0 ? "pr-zero" : ""}>{n0.format(i.estoque)}</b></div>
          </button>
        ))}
      </div>
      {!carregando && !itens.length && !erro && <div className="pr-sub">Nenhum produto encontrado.</div>}
      {temMais && <div className="pr-sub" style={{ marginTop: 10 }}>Mostrando os primeiros resultados — refine a busca ou os filtros.</div>}
      <div className="pr-rodape">Base atualizada em {dh(atualizadoEm)}</div>
      {aberto && <DetalheProduto item={aberto} onFechar={() => setAberto(null)} />}
    </div>
  );
}

function DetalheProduto({ item, onFechar }: { item: Item; onFechar: () => void }) {
  const [dias, setDias] = useState(30);
  const [d, setD] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<"lojas" | "grade" | "precos">("lojas");
  const [linhas, setLinhas] = useState<{ tipo: "venda" | "compra" | "transf"; loja: string | null; titulo: string } | null>(null);

  useEffect(() => {
    setD(null); setErro(null);
    pegar<Detalhe>(`/api/produtos/detalhe?rede=${encodeURIComponent(item.rede)}&ref=${encodeURIComponent(item.ref)}&dias=${dias}`)
      .then(setD).catch((e) => setErro(e.message));
  }, [item, dias]);

  const lojas = useOrdem(d?.lojas ?? [], { col: "estoque", dir: -1 });

  return (
    <div className="pr-fundo" onClick={onFechar}>
      <div className="pr-folha" onClick={(e) => e.stopPropagation()}>
        <div className="pr-topo">
          <div>
            <h2>{item.descricao}</h2>
            <div className="pr-sub">{item.rede} · ref {item.ref} · {item.refFornecedor ?? "—"} · {item.fornecedor ?? "—"} · {item.colecao ?? "—"}</div>
          </div>
          <button className="pr-fechar" onClick={onFechar} aria-label="Fechar">✕</button>
        </div>
        {erro && <div className="pr-erro">{erro}</div>}
        {!d && !erro && <div style={{ marginTop: 12 }}><Esqueleto linhas={5} /></div>}
        {d && (
          <>
            <div className="pr-kpis">
              <div className="pr-kpi"><b>{n0.format(d.totais.estoque)}</b><span>Estoque</span></div>
              <div className="pr-kpi"><b>{brl(d.produto.preco)}</b><span>Varejo</span></div>
              <div className="pr-kpi"><b>{brl(d.produto.custo)}</b><span>Custo</span></div>
            </div>
            <div className="pr-abas">
              {([["lojas", "Lojas"], ["grade", "Grade"], ["precos", "Preços"]] as const).map(([k, t]) => (
                <button key={k} className={aba === k ? "ativa" : ""} onClick={() => setAba(k)}>{t}</button>
              ))}
              <span style={{ flex: 1 }} />
              <label className="pr-sub">Período&nbsp;
                <select value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                  {[7, 30, 60, 90, 180, 365].map((x) => <option key={x} value={x}>{x} dias</option>)}
                </select>
              </label>
            </div>

            {aba === "lojas" && (
              <div className="pr-tabela-wrap"><table className="pr-tabela"><thead><tr>
                {([["loja", "Loja", false], ["estoque", "Estoque", true], ["venda", "Venda", true], ["compra", "Compra", true], ["transf", "Transf.", true]] as const).map(([c, t, num]) => (
                  <th key={c} onClick={() => lojas.alternar(c, num)}>{t}{lojas.seta(c)}</th>))}
              </tr></thead><tbody>
                {lojas.ordenadas.map((l) => (
                  <tr key={l.loja}>
                    <td>{l.loja}</td>
                    <td>{n0.format(l.estoque)}</td>
                    <td>{l.venda ? <button className="pr-num" onClick={() => setLinhas({ tipo: "venda", loja: l.loja, titulo: l.loja })}>{n0.format(l.venda)}</button> : 0}</td>
                    <td>{l.compra ? <button className="pr-num" onClick={() => setLinhas({ tipo: "compra", loja: l.loja, titulo: l.loja })}>{n0.format(l.compra)}</button> : 0}</td>
                    <td>{l.transf ? <button className="pr-num" onClick={() => setLinhas({ tipo: "transf", loja: l.loja, titulo: l.loja })}>{n0.format(l.transf)}</button> : 0}</td>
                  </tr>))}
                <tr><td><b>Total</b></td><td><b>{n0.format(d.totais.estoque)}</b></td>
                  <td><button className="pr-num" onClick={() => setLinhas({ tipo: "venda", loja: null, titulo: "Todas as lojas" })}>{n0.format(d.totais.venda)}</button></td>
                  <td><button className="pr-num" onClick={() => setLinhas({ tipo: "compra", loja: null, titulo: "Todas as lojas" })}>{n0.format(d.totais.compra)}</button></td>
                  <td><button className="pr-num" onClick={() => setLinhas({ tipo: "transf", loja: null, titulo: "Todas as lojas" })}>{n0.format(d.totais.transf)}</button></td></tr>
              </tbody></table></div>
            )}

            {aba === "grade" && <Grade d={d} />}

            {aba === "precos" && (
              <div className="pr-tabela-wrap"><table className="pr-tabela"><thead><tr><th>Preço</th><th>Valor</th></tr></thead><tbody>
                {([["Varejo", d.produto.preco], ["Original", d.produto.precoOriginal], ["Off-frio", d.produto.precoOffrio], ["Custo bruto", d.produto.custoBruto], ["Custo total", d.produto.custo]] as const).map(([t, v]) =>
                  <tr key={t}><td>{t}</td><td>{brl(v)}</td></tr>)}
              </tbody></table>
              <div className="pr-sub" style={{ padding: 10 }}>Histórico de preços: em preparação.</div></div>
            )}
            <div className="pr-rodape">Base atualizada em {dh(d.atualizadoEm)} · período {dataBr(d.periodo.ini)} a {dataBr(d.periodo.fim)}</div>
          </>
        )}
      </div>
      {linhas && d && <LinhasFolha item={item} dias={dias} {...linhas} onFechar={() => setLinhas(null)} />}
    </div>
  );
}

function Grade({ d }: { d: Detalhe }) {
  const porLoja = useOrdem(d.lojas.filter((l) => l.estoque), { col: "estoque", dir: -1 });
  const cols = d.tamanhos;
  return (
    <div className="pr-tabela-wrap"><table className="pr-tabela"><thead><tr>
      <th onClick={() => porLoja.alternar("loja", false)}>Loja{porLoja.seta("loja")}</th>
      {cols.map((t) => <th key={t}>{t}</th>)}
      <th onClick={() => porLoja.alternar("estoque", true)}>Total{porLoja.seta("estoque")}</th>
    </tr></thead><tbody>
      {porLoja.ordenadas.map((l) => (
        <tr key={l.loja}><td>{l.loja}</td>{cols.map((t) => <td key={t}>{l.porTamanho[t] ? n0.format(l.porTamanho[t]) : "·"}</td>)}<td><b>{n0.format(l.estoque)}</b></td></tr>))}
    </tbody></table></div>
  );
}

const TITULO = { venda: "Vendas", compra: "Compras (entradas)", transf: "Transferências" } as const;

function LinhasFolha({ item, dias, tipo, loja, titulo, onFechar }: { item: Item; dias: number; tipo: "venda" | "compra" | "transf"; loja: string | null; titulo: string; onFechar: () => void }) {
  const [linhas, setLinhas] = useState<any[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    pegar<{ linhas: any[] }>(`/api/produtos/linhas?rede=${encodeURIComponent(item.rede)}&ref=${encodeURIComponent(item.ref)}&tipo=${tipo}&dias=${dias}${loja != null ? `&loja=${encodeURIComponent(loja)}` : ""}`)
      .then((r) => setLinhas(r.linhas)).catch((e) => setErro(e.message));
  }, [item, tipo, loja, dias]);
  const colunas: [string, string, boolean][] =
    tipo === "venda" ? [["data", "Data", false], ["loja", "Loja", false], ["boleta", "Boleta", false], ["vendedor", "Vendedor", false], ["tamanho", "Tam.", false], ["qtd", "Qtd", true], ["valor", "Valor", true]]
    : tipo === "compra" ? [["data", "Data", false], ["loja", "Loja", false], ["nota", "Nota", true], ["fornecedor", "Fornecedor", false], ["tamanho", "Tam.", false], ["qtd", "Qtd", true], ["custo", "Custo", true]]
    : [["data", "Data", false], ["origem", "Origem", false], ["destino", "Destino", false], ["motivo", "Motivo", false], ["tamanho", "Tam.", false], ["qtd", "Qtd", true]];
  const o = useOrdem(linhas ?? [], { col: "data", dir: -1 });
  return (
    <div className="pr-fundo" style={{ zIndex: 70 }} onClick={(e) => { e.stopPropagation(); onFechar(); }}>
      <div className="pr-folha" onClick={(e) => e.stopPropagation()}>
        <div className="pr-topo"><div><h2>{TITULO[tipo]} — {titulo}</h2><div className="pr-sub">{item.descricao} · últimos {dias} dias</div></div>
          <button className="pr-fechar" onClick={onFechar}>✕</button></div>
        {erro && <div className="pr-erro">{erro}</div>}
        {!linhas && !erro && <div style={{ marginTop: 12 }}><Esqueleto linhas={8} /></div>}
        {linhas && (
          <div className="pr-tabela-wrap" style={{ marginTop: 10 }}><table className="pr-tabela"><thead><tr>
            {colunas.map(([c, t, num]) => <th key={c} onClick={() => o.alternar(c, num)}>{t}{o.seta(c)}</th>)}
          </tr></thead><tbody>
            {o.ordenadas.map((r, i) => (
              <tr key={i}>{colunas.map(([c]) => <td key={c}>{c === "data" ? dataBr(r.data) : c === "valor" || c === "custo" ? brl(r[c]) : r[c] ?? "—"}</td>)}</tr>))}
          </tbody></table></div>
        )}
        {linhas && !linhas.length && <div className="pr-sub" style={{ marginTop: 10 }}>Nenhum lançamento no período.</div>}
      </div>
    </div>
  );
}
