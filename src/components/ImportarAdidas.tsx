"use client";

import { useEffect, useMemo, useState } from "react";
import { Esqueleto } from "@/components/Esqueleto";
import { BotaoProgresso } from "@/components/BotaoProgresso";

interface Linha {
  f: File; loja: string; grupo: string; revisao: boolean; produtos: number; pecas: number; valor: number; erro?: string;
  acao: "" | "substituir" | "somar" | "pular"; incluir: boolean;
}
interface PedidoRes { id: string; modelo: string; nome: string }
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Vários arquivos do portal adidas (um por loja) viram UM pedido; se a loja já existe no pedido, pergunta substituir ou somar. */
export function ImportarAdidas({ arquivos, pedidos, modelos = [], onFim }: { arquivos: File[]; pedidos: PedidoRes[]; modelos?: string[]; onFim: (msg: string) => void }) {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [destino, setDestino] = useState(""); // "" = novo pedido
  const [existentes, setExistentes] = useState<Record<string, { grupo: string | null; pecas: number }>>({});
  const [modelo, setModelo] = useState("adidas"); const [colecao, setColecao] = useState(""); const [nome, setNome] = useState(""); const [nomeEd, setNomeEd] = useState(false);
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [prog, setProg] = useState<{ i: number; n: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // pedidos já existentes do mesmo modelo (primeira palavra) e as lojas que cada um tem: evita criar pedido duplicado
  const [outros, setOutros] = useState<{ p: PedidoRes; lojas: Set<string> }[]>([]);
  const [criarMesmoAssim, setCriarMesmoAssim] = useState(false);

  useEffect(() => { if (!nomeEd) setNome([modelo.trim(), colecao.trim()].filter(Boolean).join(" ")); }, [modelo, colecao, nomeEd]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const out: Linha[] = []; let col = "";
      for (const f of arquivos) {
        const fd = new FormData(); fd.set("arquivo", f);
        const r = await fetch("/api/pedidos/analisar", { method: "POST", body: fd }); const d = await r.json().catch(() => ({}));
        if (r.ok && d.layout === "adidas" && !col && d.colecao) col = d.colecao;
        if (r.ok && d.layout === "adidas") out.push({ f, loja: d.loja, grupo: d.grupo ?? "", revisao: d.revisao, produtos: d.totalProdutos, pecas: d.pecas, valor: d.valor, acao: "", incluir: true });
        else out.push({ f, loja: "", grupo: "", revisao: false, produtos: 0, pecas: 0, valor: 0, erro: d.error ?? "Layout não reconhecido (não é planilha do portal adidas).", acao: "", incluir: false });
        if (!vivo) return;
      }
      setLinhas(out); if (col) setColecao((c) => c || col);
    })();
    return () => { vivo = false; };
  }, [arquivos]);

  useEffect(() => {
    if (!destino) { setExistentes({}); return; }
    fetch(`/api/pedidos/${destino}/lojas`).then((r) => r.json()).then((d) => setExistentes(Object.fromEntries((d.lojas ?? []).map((l: any) => [l.loja, l])))).catch(() => {});
    const p = pedidos.find((x) => x.id === destino); if (p) setModelo(p.modelo);
  }, [destino, pedidos]);

  const chaveModelo = modelo.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  useEffect(() => {
    if (destino || !chaveModelo) { setOutros([]); return; }
    const sim = pedidos.filter((p) => p.modelo.trim().split(/\s+/)[0]?.toLowerCase() === chaveModelo);
    let vivo = true;
    Promise.all(sim.map((p) => fetch(`/api/pedidos/${p.id}/lojas`).then((r) => r.json()).then((d) => ({ p, lojas: new Set<string>((d.lojas ?? []).map((l: any) => l.loja)) })).catch(() => ({ p, lojas: new Set<string>() }))))
      .then((x) => { if (vivo) setOutros(x); });
    return () => { vivo = false; };
  }, [destino, chaveModelo, pedidos]);

  // lojas repetidas na própria seleção (ex.: original + revisão)
  const repetidas = useMemo(() => {
    const cont = new Map<string, number>();
    (linhas ?? []).filter((l) => l.incluir && l.loja).forEach((l) => cont.set(l.loja, (cont.get(l.loja) ?? 0) + 1));
    return new Set([...cont.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  }, [linhas]);
  const vistas = new Set<string>();
  const precisaAcao = (l: Linha, primeira: boolean) => l.incluir && !l.erro && ((!!existentes[l.loja]) || (repetidas.has(l.loja) && !primeira));

  if (!linhas) return <div style={{ marginTop: 8 }}><Esqueleto linhas={4} /><span style={{ color: "var(--text-dim)", fontSize: 12 }}>Lendo {arquivos.length} arquivo(s)…</span></div>;

  const upd = (i: number, p: Partial<Linha>) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const marcas = linhas.map((l) => { const primeira = !vistas.has(l.loja); if (l.incluir) vistas.add(l.loja); return primeira; });
  const pendente = linhas.some((l, i) => precisaAcao(l, marcas[i]) && !l.acao) || linhas.some((l) => l.incluir && !l.erro && !l.loja);
  const sel = linhas.filter((l) => l.incluir && !l.erro && l.acao !== "pular");
  const lojasLote = new Set(linhas.filter((l) => l.incluir && !l.erro).map((l) => l.loja));
  const comLojasRepetidas = outros.map((o) => ({ ...o, comuns: [...lojasLote].filter((x) => o.lojas.has(x)) }));
  const avisoDup = !destino && outros.length > 0 && !criarMesmoAssim;
  const faltaMeta = !destino && !modelo.trim();

  async function importar() {
    setErro(null); let pedidoId = destino; const msgs: string[] = []; let pecas = 0;
    const ordem = linhas!.map((l, i) => ({ l, i })).filter(({ l }) => l.incluir && !l.erro && l.acao !== "pular");
    setProg({ i: 0, n: ordem.length });
    const jaFeitas = new Set<string>();
    for (let k = 0; k < ordem.length; k++) {
      const { l } = ordem[k];
      const jaExiste = !!existentes[l.loja] || jaFeitas.has(l.loja);
      const modo = jaExiste ? (l.acao || "substituir") : "novo";
      const fd = new FormData();
      fd.set("arquivo", l.f); fd.set("loja", l.loja); fd.set("grupo", l.grupo); fd.set("modo", modo);
      if (pedidoId) fd.set("pedidoId", pedidoId); else { fd.set("modelo", modelo); fd.set("nome", nome); fd.set("colecao", colecao); fd.set("data", data); }
      const r = await fetch("/api/pedidos/importar-arquivo", { method: "POST", body: fd }); const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(`${l.f.name}: ${d.error ?? "erro ao gravar"}. O que já foi importado ficou no pedido.`); setProg(null); return; }
      pedidoId = d.pedidoId; jaFeitas.add(l.loja); pecas += d.pecas; if (d.avisos?.length) msgs.push(...d.avisos);
      setProg({ i: k + 1, n: ordem.length });
    }
    setProg(null);
    onFim(`Importado: ${ordem.length} arquivo(s), ${pecas.toLocaleString("pt-BR")} peças.${msgs.length ? " " + msgs.join(" ") : ""}`);
  }

  const inp: React.CSSProperties = { padding: "3px 6px", border: "1px solid var(--border)", borderRadius: 4, fontSize: 12 };
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, alignItems: "center" }}>
        <select value={destino} onChange={(e) => setDestino(e.target.value)} style={inp}>
          <option value="">Novo pedido</option>
          {pedidos.map((p) => <option key={p.id} value={p.id}>Adicionar a: {p.nome}</option>)}
        </select>
        {!destino && (<>
          <input list="modelos-adidas" value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="Modelo" style={inp} />
          <datalist id="modelos-adidas">{modelos.map((m) => <option key={m} value={m} />)}</datalist>
          <input value={colecao} onChange={(e) => setColecao(e.target.value)} placeholder="Coleção (ex.: SS27 P2)" style={inp} />
          <input value={nome} onChange={(e) => { setNome(e.target.value); setNomeEd(e.target.value.trim() !== ""); }} placeholder="Nome do pedido" style={{ ...inp, minWidth: 240 }} />
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} title="Início da entrega" style={inp} />
        </>)}
      </div>
      {!destino && outros.length > 0 && (
        <div style={{ margin: "0 0 10px", padding: "8px 10px", border: "1px solid #f59e0b", background: "#fffbeb", borderRadius: 6, fontSize: 12 }}>
          <b>Já existe pedido deste modelo.</b> Importar como novo pedido pode duplicar as lojas:
          {comLojasRepetidas.map(({ p, lojas, comuns }) => (
            <div key={p.id} style={{ marginTop: 4 }}>
              • <b>{p.nome}</b> — {lojas.size} loja(s){comuns.length ? `, ${comuns.length} delas neste lote (${comuns.slice(0, 6).join(", ")}${comuns.length > 6 ? "…" : ""})` : ", nenhuma deste lote"}{" "}
              <button type="button" className="eb" style={{ padding: "1px 8px" }} onClick={() => setDestino(p.id)}>Adicionar a este pedido</button>
            </div>))}
          <label style={{ display: "block", marginTop: 6 }}><input type="checkbox" checked={criarMesmoAssim} onChange={(e) => setCriarMesmoAssim(e.target.checked)} /> É outro pedido (outra coleção/entrega), criar novo mesmo assim</label>
        </div>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead><tr style={{ color: "var(--text-dim)", fontSize: 11, textAlign: "left" }}>
          <th></th><th style={{ padding: "4px 6px" }}>Arquivo</th><th>Loja</th><th>Grupo</th><th style={{ textAlign: "right" }}>Artigos</th><th style={{ textAlign: "right" }}>Peças</th><th style={{ textAlign: "right" }}>Valor a custo</th><th style={{ paddingLeft: 12 }}>Se a loja já existe</th>
        </tr></thead>
        <tbody>
          {linhas.map((l, i) => {
            const ja = existentes[l.loja]; const rep = l.incluir && repetidas.has(l.loja) && !marcas[i];
            return (
              <tr key={i} style={{ borderTop: "1px solid var(--border)", opacity: l.erro ? 0.6 : 1 }}>
                <td><input type="checkbox" checked={l.incluir} disabled={!!l.erro} onChange={(e) => upd(i, { incluir: e.target.checked })} /></td>
                <td style={{ padding: "4px 6px", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={l.f.name}>{l.f.name}{l.revisao ? " (revisão)" : ""}</td>
                <td><input value={l.loja} onChange={(e) => upd(i, { loja: e.target.value.toUpperCase() })} style={{ ...inp, width: 110 }} disabled={!!l.erro} /></td>
                <td><input value={l.grupo} onChange={(e) => upd(i, { grupo: e.target.value.toUpperCase() })} placeholder="G?" style={{ ...inp, width: 48 }} disabled={!!l.erro} /></td>
                <td style={{ textAlign: "right" }}>{l.produtos || ""}</td><td style={{ textAlign: "right" }}>{l.pecas ? l.pecas.toLocaleString("pt-BR") : ""}</td><td style={{ textAlign: "right" }}>{l.valor ? brl(l.valor) : ""}</td>
                <td style={{ paddingLeft: 12 }}>
                  {l.erro ? <span className="status-erro">{l.erro}</span>
                    : precisaAcao(l, marcas[i]) ? (
                      <span>
                        <span style={{ color: "#b45309" }}>{rep ? "repetida nesta seleção" : `já tem ${ja.pecas.toLocaleString("pt-BR")} peças`}: </span>
                        <select value={l.acao} onChange={(e) => upd(i, { acao: e.target.value as Linha["acao"] })} style={inp}>
                          <option value="">escolha…</option><option value="substituir">Substituir tudo da loja</option><option value="somar">Somar (complemento)</option><option value="pular">Pular este arquivo</option>
                        </select>
                      </span>
                    ) : <span style={{ color: "var(--text-dim)" }}>{l.incluir ? "novo" : "não importar"}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {erro && <p className="status-erro">{erro}</p>}
      <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center" }}>
        <BotaoProgresso className="eb eb-primario" ocupado={!!prog} disabled={pendente || faltaMeta || avisoDup || sel.length === 0} onClick={importar}
          rotulo={`Importar ${sel.length} arquivo(s)`} rotuloOcupado={prog ? `Importando ${prog.i}/${prog.n}…` : "Importando…"} rotuloPronto="Importado ✓" />
        {avisoDup && <span style={{ color: "#b45309", fontSize: 12 }}>Escolha "Adicionar a este pedido" ou marque que é outro pedido.</span>}
        {pendente && <span style={{ color: "var(--text-dim)", fontSize: 12 }}>Escolha o que fazer nas lojas que já existem e confira os nomes das lojas.</span>}
      </div>
    </div>
  );
}
