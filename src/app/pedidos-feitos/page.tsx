"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Esqueleto } from "@/components/Esqueleto";
import { BotaoProgresso } from "@/components/BotaoProgresso";
import { ImportarAdidas } from "@/components/ImportarAdidas";
import { ImportarGenerico } from "@/components/ImportarGenerico";

interface Ped { id: string; slug: string | null; modelo: string; nome: string; colecao: string | null; dataPedido: string | null; totalPecas: number; totalValor: number; arquivoNome: string | null }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function PedidosFeitosPage() {
  const [lista, setLista] = useState<Ped[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [imp, setImp] = useState(false);
  const [multi, setMulti] = useState<File[] | null>(null);
  const [modelos, setModelos] = useState<string[]>([]);
  useEffect(() => { fetch("/api/pedidos/modelos").then((r) => r.json()).then((d) => setModelos(d.modelos ?? [])).catch(() => {}); }, []);
  const [arq, setArq] = useState<File | null>(null);
  const [an, setAn] = useState<any>(null);
  const [lendo, setLendo] = useState(false);
  const [gen, setGen] = useState<File | null>(null);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [forn, setForn] = useState(""); const [nome, setNome] = useState(""); const [colecao, setColecao] = useState(""); const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [lojas, setLojas] = useState<{ codigo: string; gestor: string | null; grupo: string | null; sugerido: string | null; tipoLoja: string | null; ativa: boolean }[]>([]);
  const [tipoF, setTipoF] = useState("");
  const [nomeEditado, setNomeEditado] = useState(false);
  useEffect(() => { if (!nomeEditado) setNome([forn.trim(), colecao.trim()].filter(Boolean).join(" ")); }, [forn, colecao, nomeEditado]);

  function recarregar() { fetch("/api/pedidos?status=FEITO").then((r) => r.json()).then((d) => setLista(d.pedidos ?? [])); }

  async function lerVarios(fs: File[]) {
    setMulti(null); setAn(null); setMsg(null); setGen(null);
    if (fs.length > 1) { setArq(null); setMulti(fs); return; }
    const fd = new FormData(); fd.set("arquivo", fs[0]); setLendo(true);
    const r = await fetch("/api/pedidos/analisar", { method: "POST", body: fd }); const d = await r.json().catch(() => ({})); setLendo(false);
    if (r.ok && d.layout === "adidas") { setMulti(fs); return; }
    if (!r.ok || d.totalProdutos === 0) { setArq(fs[0]); setGen(fs[0]); return; } // layout desconhecido: importador por configuração
    await ler(fs[0]);
  }

  async function ler(f: File) {
    setArq(f); setAn(null); setMsg(null); setLendo(true);
    const fd = new FormData(); fd.set("arquivo", f);
    const r = await fetch("/api/pedidos/analisar", { method: "POST", body: fd });
    const d = await r.json(); setLendo(false);
    if (!r.ok) { setMsg(d.error ?? "Erro ao ler."); return; }
    setAn(d); setNome(""); setNomeEditado(false);
    setLojas((d.lojas ?? []).map((l: any) => ({ ...l, sugerido: l.grupo }))); setTipoF("");
  }

  async function gravar() {
    if (!arq) return;
    setGravando(true); setMsg(null);
    const fd = new FormData();
    fd.set("arquivo", arq); fd.set("modelo", forn); fd.set("nome", nome); fd.set("colecao", colecao); fd.set("data", data);
    fd.set("lojas", JSON.stringify(lojas.map((l) => ({ codigo: l.codigo, grupo: l.grupo, sugerido: l.sugerido }))));
    const r = await fetch("/api/pedidos/importar", { method: "POST", body: fd });
    const d = await r.json(); setGravando(false);
    if (!r.ok) { setMsg(d.error ?? "Erro ao gravar."); return; }
    setMsg(`Importado: ${d.produtos} produtos, ${d.pecas.toLocaleString("pt-BR")} peças (${brl(d.valor)} a custo).${d.avisos?.length ? " " + d.avisos.join(" ") : ""}`);
    setAn(null); setArq(null); setImp(false); recarregar();
  }

  useEffect(() => {
    fetch("/api/pedidos?status=FEITO").then((r) => r.json()).then((d) => setLista(d.pedidos ?? [])).catch((e) => setErro(String(e.message ?? e)));
  }, []);

  const t = busca.trim().toLowerCase();
  const vis = (lista ?? []).filter((p) => !t || [p.modelo, p.nome, p.colecao].some((x) => (x ?? "").toLowerCase().includes(t)));

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Pedidos feitos</h1>
        <input placeholder="Buscar modelo, pedido ou coleção" value={busca} onChange={(e) => setBusca(e.target.value)}
          style={{ marginLeft: "auto", padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 260 }} />
        <button className="eb eb-primario" onClick={() => setImp(!imp)}>{imp ? "Fechar" : "Importar planilha"}</button>
      </div>
      {msg && !imp && <p className="card" style={{ fontSize: 13 }}>{msg}</p>}
      {imp && (
        <div className="card" style={{ marginBottom: 16, fontSize: 13 }}>
          <input type="file" accept=".xlsx" multiple onChange={(e) => e.target.files?.length && lerVarios(Array.from(e.target.files))} />
          <span style={{ color: "var(--text-dim)", marginLeft: 8 }}>Pode escolher vários arquivos de uma vez (pedido adidas: um arquivo por loja).</span>
          {multi && <ImportarAdidas arquivos={multi} modelos={modelos} pedidos={(lista ?? []).map((p) => ({ id: p.id, modelo: p.modelo, nome: p.nome }))} onFim={(m) => { setMsg(m); setMulti(null); setImp(false); recarregar(); }} />}
          {gen && <ImportarGenerico arquivo={gen} modelos={modelos} pedidos={(lista ?? []).map((p) => ({ id: p.id, modelo: p.modelo, nome: p.nome }))} onFim={(m) => { setMsg(m); setGen(null); setArq(null); setImp(false); recarregar(); }} />}
          {!gen && arq && !multi && <p style={{ margin: "8px 0 0", fontSize: 12 }}>Não é isso que ele entendeu? <button type="button" className="eb" onClick={() => { setAn(null); setGen(arq); }}>Configurar colunas manualmente</button></p>}
          {lendo && <div style={{ marginTop: 8 }}><Esqueleto linhas={3} /></div>}
          {msg && <p className="status-erro">{msg}</p>}
          {an && (
            <div style={{ marginTop: 10 }}>
              <p style={{ margin: "0 0 8px" }}>
                Reconheci <b>{an.totalProdutos}</b> produtos nas abas <b>{an.abas.join(", ")}</b> (tamanhos: {an.tamanhos.join(" ")}). {an.avisos.map((a: string) => <span key={a} className="status-erro"> {a}</span>)}
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                <input list="forn" placeholder="Modelo (ex.: THUG NINE)" value={forn} onChange={(e) => setForn(e.target.value)} style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6 }} />
                <datalist id="forn">{an.modelos.map((f: string) => <option key={f} value={f} />)}</datalist>
                <input placeholder="Nome do pedido (modelo + coleção)" value={nome} onChange={(e) => { setNome(e.target.value); setNomeEditado(true); }} style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 260 }} />
                <input placeholder="Coleção" value={colecao} onChange={(e) => setColecao(e.target.value)} style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6 }} />
                <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={{ padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6 }} />
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <b>Grupo de cada loja</b>
                <select value={tipoF} onChange={(e) => setTipoF(e.target.value)} style={{ fontSize: 12, border: "1px solid var(--border)", borderRadius: 4 }}>
                  <option value="">Todos os tipos de loja</option>
                  {Array.from(new Set(lojas.map((l) => l.tipoLoja ?? "Sem tipo"))).sort().map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <span style={{ color: "var(--text-dim)" }}>a loja recebe a quantidade do grupo escolhido; deixe em branco se não comprou</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 6, margin: "8px 0 12px", maxHeight: 260, overflowY: "auto" }}>
                {lojas.map((l, i) => ({ l, i })).filter(({ l }) => !tipoF || (l.tipoLoja ?? "Sem tipo") === tipoF).map(({ l, i }) => (
                  <label key={l.codigo + i} title={`${l.tipoLoja ?? "Sem tipo"}${l.ativa ? "" : " · inativa"}`} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ minWidth: 86 }}>{l.codigo}</span>
                    <select value={l.grupo ?? ""} onChange={(e) => setLojas(lojas.map((x, j) => (j === i ? { ...x, grupo: e.target.value || null } : x)))}
                      style={{ fontSize: 12, border: "1px solid var(--border)", borderRadius: 4 }}>
                      <option value="">—</option>{an.grupos.map((g: string) => <option key={g} value={g}>{g}</option>)}
                    </select>
                    <span style={{ color: "var(--text-dim)", fontSize: 11 }}>{l.tipoLoja ?? ""}{l.ativa ? "" : " · inativa"}</span>
                  </label>
                ))}
              </div>
              <BotaoProgresso className="eb eb-primario" ocupado={gravando} disabled={!forn.trim() || !nome.trim()} onClick={gravar} rotulo="Importar pedido" rotuloOcupado="Gravando…" rotuloPronto="Importado ✓" />
            </div>
          )}
        </div>
      )}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        {erro ? <p className="status-erro" style={{ padding: 12 }}>{erro}</p>
          : lista === null ? <div style={{ padding: 12 }}><Esqueleto linhas={5} /></div>
          : vis.length === 0 ? <p style={{ padding: 16, color: "var(--text-dim)" }}>{lista.length === 0 ? "Nenhum pedido importado ainda." : "Nenhum pedido encontrado."}</p>
          : (
            <table className="tabela-notas" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead><tr style={{ textAlign: "left", color: "var(--text-dim)", fontSize: 11 }}>
                <th style={{ padding: "6px 8px" }}>Modelo</th><th style={{ padding: "6px 8px" }}>Pedido</th><th style={{ padding: "6px 8px" }}>Coleção</th>
                <th style={{ padding: "6px 8px" }}>Data</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Peças</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Valor</th>
              </tr></thead>
              <tbody>
                {vis.map((p) => (
                  <tr key={p.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "5px 8px" }}>{p.modelo}</td><td style={{ padding: "5px 8px" }}><Link href={`/pedidos-feitos/${p.slug ?? p.id}`}>{p.nome}</Link></td><td style={{ padding: "5px 8px" }}>{p.colecao ?? "—"}</td>
                    <td style={{ padding: "5px 8px" }}>{p.dataPedido ? new Date(p.dataPedido).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—"}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right" }}>{p.totalPecas.toLocaleString("pt-BR")}</td>
                    <td style={{ padding: "5px 8px", textAlign: "right" }}>{brl(p.totalValor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </div>
  );
}
