"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Esqueleto } from "@/components/Esqueleto";

interface Q { loja: string; grupo: string | null; tamanhos: Record<string, number>; total: number }
interface Prod { id: string; ref: string; descricao: string | null; cor: string | null; grupoProduto: string | null; custo: number | null; pdv: number | null; qtds: Q[] }
type Visao = "produto" | "loja" | "grupo";

const brl = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const n0 = (v: number) => v.toLocaleString("pt-BR");
const ORDEM = ["RN", "PP", "P", "M", "G", "GG", "XG", "EG", "3G", "4G", "U"];
const ordTam = (a: string, b: string) => {
  const ia = ORDEM.indexOf(a), ib = ORDEM.indexOf(b);
  if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  return parseFloat(a) - parseFloat(b) || a.localeCompare(b);
};
const fmtTam = (t: Record<string, number>) => Object.entries(t).sort((a, b) => ordTam(a[0], b[0])).map(([k, v]) => `${k}:${v}`).join("  ");
const somaTam = (acc: Record<string, number>, t: Record<string, number>) => { for (const [k, v] of Object.entries(t)) acc[k] = (acc[k] ?? 0) + v; return acc; };

const th: React.CSSProperties = { padding: "6px 8px", fontWeight: 600, textAlign: "left" };
const thR: React.CSSProperties = { ...th, textAlign: "right" };
const td: React.CSSProperties = { padding: "5px 8px" };
const tdR: React.CSSProperties = { ...td, textAlign: "right" };

export default function PedidoDetalhe({ params }: { params: { id: string } }) {
  const [d, setD] = useState<{ pedido: any; produtos: Prod[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [visao, setVisao] = useState<Visao>("produto");
  const [aberto, setAberto] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ nome: string; modelo: string; colecao: string; data: string } | null>(null);

  function carregar() { return fetch(`/api/pedidos/${params.id}`).then(async (r) => { const j = await r.json(); r.ok ? setD(j) : setErro(j.error); }).catch((e) => setErro(String(e))); }
  useEffect(() => { carregar(); }, [params.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // só o que foi comprado
  const comprados = useMemo(() => (d?.produtos ?? []).map((p) => {
    const pecas = p.qtds.reduce((a, q) => a + q.total, 0);
    const tam = p.qtds.reduce((a, q) => somaTam(a, Object.fromEntries(Object.entries(q.tamanhos).map(([k, v]) => [k, v]))), {} as Record<string, number>);
    return { ...p, pecas, tam, lojas: new Set(p.qtds.map((q) => q.loja)).size, valor: pecas * (p.custo ?? 0), valorPdv: pecas * (p.pdv ?? 0) };
  }).filter((p) => p.pecas > 0), [d]);

  const lojas = useMemo(() => {
    const m = new Map<string, { loja: string; grupo: string | null; pecas: number; valor: number; valorPdv: number; itens: { p: Prod; q: Q }[] }>();
    for (const p of d?.produtos ?? []) for (const q of p.qtds) {
      if (!q.total) continue;
      const l = m.get(q.loja) ?? { loja: q.loja, grupo: q.grupo, pecas: 0, valor: 0, valorPdv: 0, itens: [] };
      l.pecas += q.total; l.valor += q.total * (p.custo ?? 0); l.valorPdv += q.total * (p.pdv ?? 0); l.itens.push({ p, q }); m.set(q.loja, l);
    }
    return [...m.values()].sort((a, b) => a.loja.localeCompare(b.loja, "pt-BR"));
  }, [d]);

  const grupos = useMemo(() => {
    const m = new Map<string, { grupo: string; lojas: string[]; produtos: number; pecasPorLoja: number; valorPorLoja: number }>();
    for (const l of lojas) {
      const g = l.grupo ?? "—"; const x = m.get(g) ?? { grupo: g, lojas: [], produtos: 0, pecasPorLoja: 0, valorPorLoja: 0 };
      x.lojas.push(l.loja); x.produtos = Math.max(x.produtos, l.itens.length); x.pecasPorLoja = Math.max(x.pecasPorLoja, l.pecas); x.valorPorLoja = Math.max(x.valorPorLoja, l.valor); m.set(g, x);
    }
    return [...m.values()].sort((a, b) => a.grupo.localeCompare(b.grupo, "pt-BR", { numeric: true }));
  }, [lojas]);

  if (erro) return <p className="status-erro">{erro}</p>;
  if (!d) return <Esqueleto linhas={8} />;

  const t = busca.trim().toLowerCase();
  const casa = (...xs: (string | null | undefined)[]) => !t || xs.some((x) => (x ?? "").toLowerCase().includes(t));
  const totPecas = comprados.reduce((a, p) => a + p.pecas, 0), totValor = comprados.reduce((a, p) => a + p.valor, 0), totPdv = comprados.reduce((a, p) => a + p.valorPdv, 0);

  async function salvarEdicao() {
    if (!edit) return;
    await fetch(`/api/pedidos/${params.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) });
    setEdit(null); await carregar();
  }
  const aba = (v: Visao, r: string) => (
    <button className={`eb${visao === v ? " eb-primario" : ""}`} onClick={() => { setVisao(v); setAberto(null); }}>{r}</button>
  );

  return (
    <div>
      <p style={{ margin: "0 0 4px" }}><Link href="/pedidos-feitos">← Pedidos feitos</Link></p>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>{d.pedido.nome}</h1>
        <button className="eb" onClick={() => setEdit(edit ? null : { nome: d.pedido.nome, modelo: d.pedido.modelo, colecao: d.pedido.colecao ?? "", data: d.pedido.dataPedido ? String(d.pedido.dataPedido).slice(0, 10) : "" })}>{edit ? "Cancelar edição" : "Editar"}</button>
      </div>
      {edit && (
        <div className="card" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, fontSize: 13 }}>
          <input value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} placeholder="Nome do pedido" style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 260 }} />
          <input value={edit.modelo} onChange={(e) => setEdit({ ...edit, modelo: e.target.value })} placeholder="Modelo" style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6 }} />
          <input value={edit.colecao} onChange={(e) => setEdit({ ...edit, colecao: e.target.value })} placeholder="Coleção" style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6 }} />
          <input type="date" value={edit.data} onChange={(e) => setEdit({ ...edit, data: e.target.value })} title="Data de início da entrega" style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6 }} />
          <button className="eb eb-primario" onClick={salvarEdicao}>Salvar</button>
        </div>
      )}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {[
          ["Modelo", d.pedido.modelo], ["Coleção", d.pedido.colecao ?? "—"],
          ["Entrega a partir de", d.pedido.dataPedido ? new Date(d.pedido.dataPedido).toLocaleDateString("pt-BR") : "—"],
          ["Produtos comprados", n0(comprados.length)], ["Lojas", n0(lojas.length)], ["Peças", n0(totPecas)],
          ["Valor a custo", brl(totValor)], ["Valor a PDV", brl(totPdv)],
        ].map(([k, v]) => (
          <div key={k} style={{ background: "var(--bg-neutral, #f3f4f6)", borderRadius: 8, padding: "8px 12px", minWidth: 110 }}>
            <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{k}</div><div style={{ fontWeight: 600 }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        {aba("produto", "Por produto")}{aba("loja", "Por loja")}{aba("grupo", "Grupos")}
        <input placeholder={visao === "loja" ? "Buscar loja" : "Buscar referência, descrição ou cor"} value={busca} onChange={(e) => setBusca(e.target.value)}
          style={{ marginLeft: "auto", padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 260 }} />
      </div>
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        {visao === "produto" && (
          <table className="tabela-notas" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ color: "var(--text-dim)", fontSize: 11 }}>
              <th style={th}>Referência</th><th style={th}>Descrição</th><th style={th}>Cor</th><th style={th}>Tipo</th><th style={thR}>Custo</th><th style={thR}>PDV</th>
              <th style={thR}>Lojas</th><th style={thR}>Peças</th><th style={th}>Tamanhos (total)</th><th style={thR}>Valor a custo</th>
            </tr></thead>
            <tbody>
              {comprados.filter((p) => casa(p.ref, p.descricao, p.cor, p.grupoProduto)).map((p) => (
                <Fragment key={p.id}>
                  <tr style={{ borderTop: "1px solid var(--border)", cursor: "pointer" }} onClick={() => setAberto(aberto === p.id ? null : p.id)}>
                    <td style={td}>{aberto === p.id ? "▾" : "▸"} {p.ref}</td><td style={td}>{p.descricao}</td><td style={td}>{p.cor}</td><td style={td}>{p.grupoProduto}</td>
                    <td style={tdR}>{brl(p.custo)}</td><td style={tdR}>{brl(p.pdv)}</td><td style={tdR}>{p.lojas}</td><td style={tdR}>{n0(p.pecas)}</td><td style={td}>{fmtTam(p.tam)}</td><td style={tdR}>{brl(p.valor)}</td>
                  </tr>
                  {aberto === p.id && (
                    <tr><td colSpan={10} style={{ background: "var(--bg-neutral, #f9fafb)", padding: "6px 16px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 4 }}>
                        {[...p.qtds].sort((a, b) => a.loja.localeCompare(b.loja, "pt-BR")).map((q) => (
                          <div key={q.loja}><b>{q.loja}</b> <span style={{ color: "var(--text-dim)" }}>{q.grupo}</span> · {fmtTam(q.tamanhos)} · <b>{q.total}</b></div>
                        ))}
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        {visao === "loja" && (
          <table className="tabela-notas" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ color: "var(--text-dim)", fontSize: 11 }}>
              <th style={th}>Loja</th><th style={th}>Grupo</th><th style={thR}>Itens</th><th style={thR}>Peças</th><th style={thR}>Valor a custo</th><th style={thR}>Valor a PDV</th>
            </tr></thead>
            <tbody>
              {lojas.filter((l) => casa(l.loja)).map((l) => (
                <Fragment key={l.loja}>
                  <tr style={{ borderTop: "1px solid var(--border)", cursor: "pointer" }} onClick={() => setAberto(aberto === l.loja ? null : l.loja)}>
                    <td style={td}>{aberto === l.loja ? "▾" : "▸"} {l.loja}</td><td style={td}>{l.grupo}</td><td style={tdR}>{l.itens.length}</td><td style={tdR}>{n0(l.pecas)}</td><td style={tdR}>{brl(l.valor)}</td><td style={tdR}>{brl(l.valorPdv)}</td>
                  </tr>
                  {aberto === l.loja && (
                    <tr><td colSpan={6} style={{ background: "var(--bg-neutral, #f9fafb)", padding: "6px 16px" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead><tr style={{ color: "var(--text-dim)", fontSize: 11 }}><th style={th}>Referência</th><th style={th}>Descrição</th><th style={th}>Cor</th><th style={th}>Tamanhos</th><th style={thR}>Peças</th><th style={thR}>Valor a custo</th></tr></thead>
                        <tbody>{l.itens.map(({ p, q }) => (
                          <tr key={p.id} style={{ borderTop: "1px solid var(--border)" }}>
                            <td style={td}>{p.ref}</td><td style={td}>{p.descricao}</td><td style={td}>{p.cor}</td><td style={td}>{fmtTam(q.tamanhos)}</td><td style={tdR}>{q.total}</td><td style={tdR}>{brl(q.total * (p.custo ?? 0))}</td>
                          </tr>))}</tbody>
                      </table>
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        {visao === "grupo" && (
          <table className="tabela-notas" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ color: "var(--text-dim)", fontSize: 11 }}>
              <th style={th}>Grupo</th><th style={thR}>Lojas</th><th style={thR}>Produtos por loja</th><th style={thR}>Peças por loja</th><th style={thR}>Valor por loja</th><th style={th}>Lojas do grupo</th>
            </tr></thead>
            <tbody>{grupos.map((g) => (
              <tr key={g.grupo} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={td}><b>{g.grupo}</b></td><td style={tdR}>{g.lojas.length}</td><td style={tdR}>{g.produtos}</td><td style={tdR}>{n0(g.pecasPorLoja)}</td><td style={tdR}>{brl(g.valorPorLoja)}</td>
                <td style={{ ...td, whiteSpace: "normal" }}>{g.lojas.join(", ")}</td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
