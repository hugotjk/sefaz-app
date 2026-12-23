"use client";

import { EsqueletoTabela } from "@/components/Esqueleto";
import { CampoObs } from "@/components/CampoObs";
import { Fragment, useEffect, useRef, useState } from "react";

interface Emissao {
  id: string; loja: string; ambiente: number; serie: number; numero: number; chave: string; status: string;
  cStat: string | null; xMotivo: string | null; nProt: string | null; vNF: string;
  notaOriginalNumero: string; caso: string; createdAt: string;
  cartas?: number; fornecedor: string | null; creditoStatus: string; creditoObs: string | null; creditoAtualizadoEm: string | null;
}

const CREDITO: { v: string; rotulo: string; cor: string }[] = [
  { v: "PENDENTE", rotulo: "A cobrar", cor: "#d97706" },
  { v: "COBRADO", rotulo: "Cobrado", cor: "#2563eb" },
  { v: "PAGO", rotulo: "Pago pelo fornecedor", cor: "#15803d" },
  { v: "CONTESTADO", rotulo: "Contestado", cor: "#dc2626" },
];

// Ordem da lista: pendências (sem resposta/assinada) primeiro, depois autorizadas, rejeitadas, denegadas e canceladas.
const GRUPOS: { id: string; rotulo: string; status: string[]; cor: string }[] = [
  { id: "PEND", rotulo: "sem resposta", status: ["INCERTA", "ASSINADA"], cor: "#d97706" },
  { id: "AUT", rotulo: "autorizadas", status: ["AUTORIZADA"], cor: "#15803d" },
  { id: "REJ", rotulo: "rejeitadas", status: ["REJEITADA"], cor: "#dc2626" },
  { id: "DEN", rotulo: "denegadas", status: ["DENEGADA"], cor: "#dc2626" },
  { id: "CAN", rotulo: "canceladas", status: ["CANCELADA"], cor: "#6b7280" },
];

const COR: Record<string, string> = {
  AUTORIZADA: "#15803d", CANCELADA: "#6b7280", REJEITADA: "#dc2626", DENEGADA: "#dc2626", INCERTA: "#d97706", ASSINADA: "#d97706",
};

interface Rascunho {
  id: string; loja: string; fornecedor: string; notaOriginalNumero: string; caso: string; obs: string | null; itens: number; valor: number; updatedAt: string;
}

/** Botão "Excluir" que só age depois de mantido pressionado até encher (sem janela de confirmação). */
function BotaoSegurar({ onConcluir, children, ms = 1200, titulo }: { onConcluir: () => void; children: React.ReactNode; ms?: number; titulo?: string }) {
  const fill = useRef<HTMLSpanElement>(null);
  const raf = useRef(0);
  const t0 = useRef(0);
  const ativo = useRef(false);
  function passo(agora: number) {
    if (!ativo.current) return;
    const p = Math.min(1, (agora - t0.current) / ms);
    if (fill.current) fill.current.style.width = `${p * 100}%`;
    if (p >= 1) { ativo.current = false; onConcluir(); return; }
    raf.current = requestAnimationFrame(passo);
  }
  function iniciar() {
    if (ativo.current) return;
    ativo.current = true; t0.current = performance.now();
    if (fill.current) fill.current.style.transition = "none";
    raf.current = requestAnimationFrame(passo);
  }
  function parar() {
    if (!ativo.current) return;
    ativo.current = false; cancelAnimationFrame(raf.current);
    if (fill.current) { fill.current.style.transition = "width .25s"; fill.current.style.width = "0%"; }
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <button type="button" className="eb eb-perigo eb-segurar" title={titulo}
      onPointerDown={(e) => { e.preventDefault(); iniciar(); }}
      onPointerUp={parar} onPointerLeave={parar} onPointerCancel={parar}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); iniciar(); } }}
      onKeyUp={(e) => { if (e.key === "Enter" || e.key === " ") parar(); }}
      onContextMenu={(e) => e.preventDefault()}>
      <span ref={fill} className="eb-fill" />
      <span>{children}</span>
    </button>
  );
}

export default function NotasEmitidasPage() {
  const [rascunhos, setRascunhos] = useState<Rascunho[]>([]);
  const [lista, setLista] = useState<Emissao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState<Emissao | null>(null);
  const [cartaDe, setCartaDe] = useState<Emissao | null>(null);
  const [textoCarta, setTextoCarta] = useState("");
  const [cartasAnt, setCartasAnt] = useState<{ seq: number; texto: string; dhEvento: string }[]>([]);
  const [just, setJust] = useState("");
  const [filtroCredito, setFiltroCredito] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaRasc, setBuscaRasc] = useState("");
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  async function carregar() {
    const res = await fetch("/api/emissor/emissoes");
    const data = await res.json();
    setLista(data.emissoes ?? []);
    const r = await (await fetch("/api/emissor/rascunhos")).json();
    setRascunhos(r.rascunhos ?? []);
    setCarregando(false);
  }
  useEffect(() => { carregar(); }, []);

  async function acao(id: string, acao: "consultar" | "reenviar") {
    setOcupado(id); setErro(null);
    const res = await fetch(`/api/emissor/emissoes/${id}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao }),
    });
    const data = await res.json();
    if (!res.ok) setErro(data.error ?? "Erro.");
    setOcupado(null);
    await carregar();
  }

  async function marcarCredito(id: string, dados: { creditoStatus?: string; creditoObs?: string }) {
    setErro(null);
    const res = await fetch(`/api/emissor/emissoes/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados),
    });
    const data = await res.json();
    if (!res.ok) { setErro(data.error ?? "Erro."); return; }
    setLista((l) => l.map((e) => (e.id === id ? { ...e, ...data.emissao } : e)));
  }

  // Só notas autorizadas em produção entram no controle de crédito. Nada some da lista: o filtro é opcional.
  const controlaCredito = (e: Emissao) => e.status === "AUTORIZADA" && e.ambiente === 1;
  const resumo = CREDITO.map((c) => {
    const ns = lista.filter((e) => controlaCredito(e) && e.creditoStatus === c.v);
    return { ...c, n: ns.length, total: ns.reduce((a, e) => a + Number(e.vNF), 0) };
  });
  // Sugestões do campo de observação: as já usadas (emitidas e rascunhos), as mais frequentes primeiro.
  const sugestoesObs = (() => {
    const cont = new Map<string, number>();
    for (const x of [...lista.map((e) => e.creditoObs), ...rascunhos.map((r) => r.obs)]) {
      const v = (x ?? "").trim();
      if (v) cont.set(v, (cont.get(v) ?? 0) + 1);
    }
    return [...cont.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).map(([v]) => v);
  })();
  const termo = busca.trim().toLowerCase();
  const visiveis = lista.filter(
    (e) =>
      (!filtroCredito || (controlaCredito(e) && e.creditoStatus === filtroCredito)) &&
      (!termo || [e.fornecedor, e.loja, e.notaOriginalNumero, e.caso, String(e.numero), e.creditoObs].some((x) => (x ?? "").toLowerCase().includes(termo)))
  );

  // Agrupa o que está na tela por situação (mais nova primeiro) e soma o valor de cada grupo.
  const conhecidos = GRUPOS.flatMap((g) => g.status);
  const grupos = [...GRUPOS, { id: "OUT", rotulo: "outras", status: [] as string[], cor: "#6b7280" }]
    .map((g) => {
      const itens = visiveis
        .filter((e) => (g.id === "OUT" ? !conhecidos.includes(e.status) : g.status.includes(e.status)))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const total = Math.round(itens.reduce((t, e) => t + Number(e.vNF) * 100, 0)) / 100;
      return { ...g, itens, total };
    })
    .filter((g) => g.itens.length > 0);

  // Copia, para colar no corpo de um e-mail: uma frase + tabela formatada (HTML) e o mesmo em texto simples.
  async function copiarParaEmail(e: Emissao) {
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const valor = `R$ ${Number(e.vNF).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const data = new Date(e.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const linhas: [string, string, boolean][] = [
      ["Loja", e.loja, false],
      ["Fornecedor", e.fornecedor ?? "—", false],
      ["NF de devolução", `nº ${e.numero} · série ${e.serie}`, true],
      ["Referente à NF", e.notaOriginalNumero, false],
      ["Case", e.caso || "—", false],
      ["Valor", valor, true],
      ["Emitida em", data, false],
    ];
    const frase = "Segue crédito aprovado.";
    const borda = "border:1px solid #d9dee5;padding:6px 10px;";
    const html =
      `<div style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#1f2937;">` +
      `<p style="margin:0 0 12px;">${esc(frase)}</p>` +
      `<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:13px;min-width:420px;">` +
      `<tr><td colspan="2" bgcolor="#1f3a5f" style="background:#1f3a5f;color:#ffffff;padding:7px 10px;font-weight:bold;">NF de devolução autorizada</td></tr>` +
      linhas.map(([r, v, neg]) =>
        `<tr><td bgcolor="#f3f5f8" style="${borda}background:#f3f5f8;color:#4b5563;width:140px;">${esc(r)}</td>` +
        `<td style="${borda}color:#1f2937;">${neg ? `<b>${esc(v)}</b>` : esc(v)}</td></tr>`).join("") +
      `</table></div>`;
    const texto = `${frase}\n\nNF de devolução autorizada\n` + linhas.map(([r, v]) => `${r}: ${v}`).join("\n");
    try {
      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([texto], { type: "text/plain" }),
        })]);
      } else {
        const el = document.createElement("div");
        el.contentEditable = "true"; el.style.position = "fixed"; el.style.left = "-9999px"; el.innerHTML = html;
        document.body.appendChild(el);
        const r = document.createRange(); r.selectNodeContents(el);
        const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
        document.execCommand("copy"); sel?.removeAllRanges(); document.body.removeChild(el);
      }
      setCopiadoId(e.id);
      setTimeout(() => setCopiadoId((atual) => (atual === e.id ? null : atual)), 2000);
    } catch {
      setErro("Não consegui copiar. Libere o acesso à área de transferência no navegador e tente de novo.");
    }
  }

  async function salvarObsRascunho(id: string, obs: string) {
    const res = await fetch(`/api/emissor/rascunhos/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ obs }) });
    if (!res.ok) { setErro("Não consegui salvar a observação do rascunho."); return; }
    setRascunhos((rs) => rs.map((r) => (r.id === id ? { ...r, obs: obs.trim() || null } : r)));
  }

  async function excluirRascunho(id: string) {
    if (!window.confirm("Excluir este rascunho? Nenhuma nota foi emitida, então nada fiscal é afetado.")) return;
    await fetch(`/api/emissor/rascunhos/${id}`, { method: "DELETE" });
    await carregar();
  }

  async function abrirCarta(e: Emissao) {
    setCartaDe(e); setTextoCarta(""); setErro(null); setCartasAnt([]);
    const r = await fetch(`/api/emissor/emissoes/${e.id}?tipo=cartas`);
    if (r.ok) setCartasAnt((await r.json()).cartas ?? []);
  }

  async function enviarCarta() {
    if (!cartaDe) return;
    setOcupado(cartaDe.id); setErro(null);
    const res = await fetch(`/api/emissor/emissoes/${cartaDe.id}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "carta", texto: textoCarta }),
    });
    const data = await res.json();
    setOcupado(null);
    if (!res.ok) { setErro(data.error ?? "Erro."); return; }
    setCartaDe(null); setTextoCarta("");
    await carregar();
  }

  async function cancelar() {
    if (!cancelando) return;
    setOcupado(cancelando.id); setErro(null);
    const res = await fetch(`/api/emissor/emissoes/${cancelando.id}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "cancelar", justificativa: just }),
    });
    const data = await res.json();
    setOcupado(null);
    if (!res.ok) { setErro(data.error ?? "Erro."); return; }
    setCancelando(null); setJust("");
    await carregar();
  }

  return (
    <div>
      {erro && <p className="status-erro">{erro}</p>}
      {rascunhos.length > 0 && (() => {
        const t = buscaRasc.trim().toLowerCase();
        const vis = rascunhos.filter((r) => !t || [r.loja, r.fornecedor, r.notaOriginalNumero, r.caso, r.obs].some((x) => (x ?? "").toLowerCase().includes(t)));
        const thR: React.CSSProperties = { ...th, textAlign: "left" };
        return (
          <div className="card" style={{ marginBottom: 16, padding: 0, overflowX: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 14px", fontSize: 13 }}>
              <b>Rascunhos (não enviados à SEFAZ)</b>
              <input placeholder="Buscar loja, fornecedor, NF, case ou obs." value={buscaRasc} onChange={(e) => setBuscaRasc(e.target.value)}
                style={{ marginLeft: "auto", padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 240 }} />
            </div>
            <table className="tabela-notas" style={{ width: "auto", minWidth: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--text-dim)", fontSize: 11 }}>
                  <th style={thR}>Loja</th><th style={thR}>Fornecedor — NF</th><th style={thR}>Itens · case</th>
                  <th style={{ ...thR, textAlign: "right" }}>Valor</th><th style={thR}>Obs.</th><th style={thR}>Data</th><th style={thR}></th>
                </tr>
              </thead>
              <tbody>
                {vis.length === 0 && <tr><td style={td} colSpan={7}>Nenhum rascunho encontrado.</td></tr>}
                {vis.map((r) => (
                  <tr key={r.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={td}>{r.loja}</td>
                    <td style={td}>{r.fornecedor} — NF {r.notaOriginalNumero}</td>
                    <td style={td}>{r.itens} item(ns){r.caso ? ` · case ${r.caso}` : ""}</td>
                    <td style={{ ...td, textAlign: "right" }}>{Number(r.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                    <td style={td}>
                      <CampoObs valorInicial={r.obs ?? ""} sugestoes={sugestoesObs} onSalvar={(v) => salvarObsRascunho(r.id, v)}
                        style={{ width: 220, padding: "2px 4px", fontSize: 11, border: "1px solid var(--border)", borderRadius: 4 }} />
                    </td>
                    <td style={td}>{new Date(r.updatedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    <td style={{ ...td, textAlign: "right" }}>
                      <div className="eb-acoes" style={{ justifyContent: "flex-end" }}>
                        <a className="eb" href={`/emissor-nfe/devolucao?rascunho=${r.id}`}>Abrir</a>
                        <BotaoSegurar titulo="Mantenha pressionado para excluir" onConcluir={() => excluirRascunho(r.id)}>Excluir</BotaoSegurar>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })()}
      <div className="card" style={{ marginBottom: 16, fontSize: 13, display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
        <b>Crédito com fornecedores</b>
        {resumo.map((r) => (
          <span key={r.v} style={{ cursor: "pointer", opacity: filtroCredito && filtroCredito !== r.v ? 0.5 : 1 }}
            onClick={() => setFiltroCredito(filtroCredito === r.v ? "" : r.v)} title="Clique para filtrar (clique de novo para limpar)">
            <b style={{ color: r.cor }}>{r.rotulo}</b>: {r.n} nota(s) · R$ {r.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
          </span>
        ))}
        <input placeholder="Buscar fornecedor, loja, NF, case ou obs." value={busca} onChange={(e) => setBusca(e.target.value)}
          style={{ marginLeft: "auto", padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 240 }} />
      </div>
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="tabela-notas" style={{ width: "auto", minWidth: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--text-dim)", fontSize: 11 }}>
              <th style={th}>Situação</th><th style={th}>Loja</th><th style={th}>Fornecedor</th><th style={th}>Série-nº</th>
              <th style={th}>Referente à NF</th><th style={th}>Valor</th><th style={th}>Data</th><th style={th}>Crédito</th><th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {carregando && <EsqueletoTabela colunas={9} linhas={8} />}
            {!carregando && lista.length === 0 && <tr><td style={td} colSpan={9}>Nenhuma nota emitida ainda.</td></tr>}
            {grupos.map((g) => (
              <Fragment key={g.id}>
              {g.itens.map((e) => (
              <tr key={e.id} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={{ ...td, width: 1, whiteSpace: "nowrap" }} title={`${e.cStat ?? ""} ${e.xMotivo ?? ""}`}>
                  <b style={{ color: COR[e.status] ?? "inherit" }}>{e.status === "INCERTA" ? "SEM RESPOSTA" : e.status}</b>
                  {e.ambiente === 2 && <span style={{ marginLeft: 4, fontSize: 9, background: "var(--panel-2)", padding: "0 4px", borderRadius: 3 }}>HOMOLOG.</span>}
                  {e.status !== "AUTORIZADA" && e.cStat && (
                    <span style={{ marginLeft: 6, fontSize: 10, color: "var(--text-dim)" }}>cStat {e.cStat}</span>
                  )}
                </td>
                <td style={{ ...td, maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={e.loja}>{e.loja}</td>
                <td style={{ ...td, maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={e.fornecedor ?? ""}>{e.fornecedor ?? "—"}</td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>{e.serie}-{e.numero}</td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>{e.notaOriginalNumero} <span style={{ fontSize: 10, color: "var(--text-dim)" }}>case {e.caso}</span></td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>{Number(e.vNF).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                <td style={{ ...td, whiteSpace: "nowrap" }}>{new Date(e.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                <td style={td}>
                  {controlaCredito(e) ? (
                    <div style={{ display: "flex", gap: 4, alignItems: "center" }}
                      title={e.creditoAtualizadoEm ? `Atualizado em ${new Date(e.creditoAtualizadoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : undefined}>
                      <select value={e.creditoStatus} onChange={(ev) => marcarCredito(e.id, { creditoStatus: ev.target.value })}
                        style={{ fontSize: 12, padding: "1px 2px", fontWeight: 600, color: CREDITO.find((c) => c.v === e.creditoStatus)?.cor, border: "1px solid var(--border)", borderRadius: 4 }}>
                        {CREDITO.map((c) => <option key={c.v} value={c.v}>{c.rotulo}</option>)}
                      </select>
                      <CampoObs valorInicial={e.creditoObs ?? ""} sugestoes={sugestoesObs} onSalvar={(v) => marcarCredito(e.id, { creditoObs: v })}
                        style={{ width: 150, fontSize: 11, padding: "2px 4px", border: "1px solid var(--border)", borderRadius: 4 }} />
                    </div>
                  ) : <span style={{ color: "var(--text-dim)" }}>—</span>}
                </td>
                <td style={td}>
                  <div className="eb-acoes">
                    {["REJEITADA", "INCERTA"].includes(e.status) && (
                      <button className="eb eb-primario" disabled={ocupado === e.id} onClick={() => acao(e.id, "reenviar")}>Reenviar</button>
                    )}
                    {e.status === "AUTORIZADA" && (
                      <>
                        <a className="eb" href={`/api/emissor/emissoes/${e.id}?tipo=danfe&ver=1`} target="_blank" rel="noreferrer">Ver</a>
                        <a className="eb" href={`/api/emissor/emissoes/${e.id}?tipo=danfe`}>PDF</a>
                      </>
                    )}
                    <a className="eb" href={`/api/emissor/emissoes/${e.id}?tipo=xml`}>XML</a>
                    {e.status === "AUTORIZADA" && (
                      <button className="eb" title={copiadoId === e.id ? "Copiado" : "Copiar para colar no e-mail"} aria-label="Copiar para e-mail"
                        onClick={() => copiarParaEmail(e)}
                        style={{ display: "inline-flex", alignItems: "center", color: copiadoId === e.id ? "#15803d" : undefined }}>
                        {copiadoId === e.id ? (
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
                        ) : (
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
                        )}
                      </button>
                    )}
                    {e.status === "AUTORIZADA" && (
                      <button className="eb" disabled={ocupado === e.id} onClick={() => abrirCarta(e)}
                        title={`Carta de correção${e.cartas ? ` (${e.cartas} enviada${e.cartas > 1 ? "s" : ""})` : ""}`} aria-label="Carta de correção">
                        CC{e.cartas ? ` ${e.cartas}` : ""}
                      </button>
                    )}
                    {e.status === "CANCELADA" && (
                      <a className="eb" href={`/api/emissor/emissoes/${e.id}?tipo=cancelamento`}>XML canc.</a>
                    )}
                    {["INCERTA", "ASSINADA", "AUTORIZADA", "CANCELADA"].includes(e.status) && (
                      <button className="eb" disabled={ocupado === e.id} onClick={() => acao(e.id, "consultar")}>Consultar</button>
                    )}
                    {e.status === "AUTORIZADA" && (
                      <button className="eb eb-perigo" disabled={ocupado === e.id}
                        onClick={() => { setCancelando(e); setJust(""); setErro(null); }}>Cancelar</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
              <tr style={{ background: "var(--panel-2)", borderTop: "1px solid var(--border)", borderBottom: "2px solid var(--border)" }}>
                <td colSpan={5} style={{ ...td, textAlign: "right", fontWeight: 600, color: g.cor }}>Total {g.rotulo}</td>
                <td style={{ ...td, fontWeight: 600, whiteSpace: "nowrap" }}>{g.total.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td colSpan={3} style={td}></td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {cartaDe && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60 }}
          onClick={() => !ocupado && setCartaDe(null)}>
          <form className="card" style={{ width: 520, maxWidth: "92vw" }} onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); if (textoCarta.trim().length >= 15 && !ocupado) enviarCarta(); }}>
            <h3 style={{ marginTop: 0 }}>Carta de correção — NF {cartaDe.numero} (série {cartaDe.serie})</h3>
            <p style={{ fontSize: 13, color: "var(--text-dim)" }}>
              Serve só para corrigir texto, como informações complementares, transportadora e endereço. <b>Não vale</b> para valor, quantidade,
              produto, destinatário ou datas. A carta não desfaz a nota e não pode ser apagada depois (limite de 20 por nota).
            </p>
            {cartasAnt.length > 0 && (
              <div style={{ fontSize: 12, marginBottom: 8, maxHeight: 110, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 6, padding: 6 }}>
                {cartasAnt.map((c) => (
                  <div key={c.seq}><b>#{c.seq}</b> · {new Date(c.dhEvento).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · {c.texto}{" "}
                    <a href={`/api/emissor/emissoes/${cartaDe.id}?tipo=cce&seq=${c.seq}`}>XML</a></div>
                ))}
              </div>
            )}
            <div className="field">
              <label>Correção (15 a 1000 caracteres) — {textoCarta.trim().length}/1000</label>
              <textarea rows={4} value={textoCarta} onChange={(e) => setTextoCarta(e.target.value)} maxLength={1000}
                style={{ width: "100%", padding: 8, border: "1px solid var(--border)", borderRadius: 6 }} />
            </div>
            {erro && <p className="status-erro">{erro}</p>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn-secundario" disabled={!!ocupado} onClick={() => setCartaDe(null)}>Voltar</button>
              <button type="submit" className="btn" disabled={!!ocupado || textoCarta.trim().length < 15}>
                {ocupado ? "Enviando..." : "Enviar carta de correção"}
              </button>
            </div>
          </form>
        </div>
      )}
      {cancelando && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}
          onClick={() => !ocupado && setCancelando(null)}>
          <form className="card" style={{ width: 460, maxWidth: "92vw" }} onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); if (just.trim().length >= 15 && !ocupado) cancelar(); }}>
            <h3 style={{ marginTop: 0 }}>Cancelar NF {cancelando.numero} (série {cancelando.serie})</h3>
            <p style={{ fontSize: 13, color: "var(--text-dim)" }}>
              O prazo normal de cancelamento é de até 24 horas após a autorização; a SEFAZ decide se ainda é possível.
              O cancelamento não pode ser desfeito.
            </p>
            <div className="field">
              <label>Justificativa (mínimo 15 caracteres)</label>
              <textarea rows={3} value={just} onChange={(e) => setJust(e.target.value)} maxLength={255}
                style={{ width: "100%", padding: 8, border: "1px solid var(--border)", borderRadius: 6 }} />
            </div>
            {erro && <p className="status-erro">{erro}</p>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn-secundario" disabled={!!ocupado} onClick={() => setCancelando(null)}>Voltar</button>
              <button type="submit" className="btn" disabled={!!ocupado || just.trim().length < 15}>
                {ocupado ? "Cancelando..." : "Cancelar a nota"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const th: React.CSSProperties = { padding: "6px 8px", fontWeight: 600 };
const td: React.CSSProperties = { padding: "5px 8px", verticalAlign: "middle" };
