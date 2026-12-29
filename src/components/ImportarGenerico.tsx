"use client";

import { useEffect, useMemo, useState } from "react";
import { Esqueleto } from "@/components/Esqueleto";
import { BotaoProgresso } from "@/components/BotaoProgresso";

type Formato = "lojas_colunas" | "loja_linha" | "tamanhos_colunas";
type Campo = "ref" | "descricao" | "cor" | "tipo" | "tamanho" | "loja" | "qtd" | "custo" | "pdv";
interface Receita { aba: string; formato: Formato; linhaCab: number; col: Partial<Record<Campo, number>>; de?: number; ate?: number; ignorar?: number[] }
interface Aba { nome: string; linhas: number; colunas: number; amostra: string[][] }
interface Res { pecas: number; valor: number; produtos: number; avisos: string[]; lojas: { loja: string; produtos: number; pecas: number; valor: number }[] }
interface PedidoRes { id: string; modelo: string; nome: string }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const letra = (n: number) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const deLetra = (s: string) => s.trim().toUpperCase().split("").reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);
const NOMES: Record<Campo, string> = { ref: "Referência", descricao: "Descrição", cor: "Cor", tipo: "Tipo/categoria", tamanho: "Tamanho", loja: "Loja", qtd: "Quantidade", custo: "Custo", pdv: "PDV" };
const CAMPOS: Record<Formato, Campo[]> = {
  lojas_colunas: ["ref", "descricao", "cor", "tipo", "tamanho", "custo", "pdv"],
  loja_linha: ["loja", "ref", "descricao", "cor", "tipo", "tamanho", "qtd", "custo", "pdv"],
  tamanhos_colunas: ["loja", "ref", "descricao", "cor", "tipo", "custo", "pdv"],
};
const FORMATOS: Record<Formato, string> = {
  lojas_colunas: "Lojas nas colunas (tamanhos nas linhas)",
  loja_linha: "Uma linha por loja, produto e tamanho",
  tamanhos_colunas: "Uma linha por loja e produto (tamanhos nas colunas)",
};

/** Importa QUALQUER planilha: o usuário confirma aba, formato e colunas; a configuração pode ser guardada para planilhas iguais. */
export function ImportarGenerico({ arquivo, pedidos, modelos = [], onFim }: { arquivo: File; pedidos: PedidoRes[]; modelos?: string[]; onFim: (msg: string) => void }) {
  const [an, setAn] = useState<{ abas: Aba[]; sugerida: { receita: Receita; origem: "salva" | "automatico"; nomeReceita?: string } | null; leitura: Res | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [rc, setRc] = useState<Receita | null>(null);
  const [res, setRes] = useState<Res | null>(null);
  const [lendo, setLendo] = useState(false);
  const [destino, setDestino] = useState("");
  const [existentes, setExistentes] = useState<Set<string>>(new Set());
  const [acoes, setAcoes] = useState<Record<string, string>>({});
  const [modelo, setModelo] = useState(""); const [colecao, setColecao] = useState(""); const [nome, setNome] = useState(""); const [nomeEd, setNomeEd] = useState(false);
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [salvar, setSalvar] = useState(false); const [nomeReceita, setNomeReceita] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => { if (!nomeEd) setNome([modelo.trim(), colecao.trim()].filter(Boolean).join(" ")); }, [modelo, colecao, nomeEd]);
  useEffect(() => {
    let vivo = true; const fd = new FormData(); fd.set("arquivo", arquivo);
    fetch("/api/pedidos/generico/analisar", { method: "POST", body: fd }).then(async (r) => { const j = await r.json(); if (!vivo) return; if (!r.ok) { setErro(j.error ?? "Erro ao abrir."); return; }
      setAn(j); setRes(j.leitura ?? null);
      setRc(j.sugerida?.receita ?? { aba: j.abas[0]?.nome ?? "", formato: "lojas_colunas", linhaCab: 1, col: {} });
      if (j.sugerida?.nomeReceita) setNomeReceita(j.sugerida.nomeReceita);
    }).catch((e) => vivo && setErro(String(e)));
    return () => { vivo = false; };
  }, [arquivo]);
  useEffect(() => {
    if (!destino) { setExistentes(new Set()); return; }
    fetch(`/api/pedidos/${destino}/lojas`).then((r) => r.json()).then((d) => setExistentes(new Set((d.lojas ?? []).map((l: any) => l.loja)))).catch(() => {});
    const p = pedidos.find((x) => x.id === destino); if (p) setModelo(p.modelo);
  }, [destino, pedidos]);

  const aba = useMemo(() => an?.abas.find((a) => a.nome === rc?.aba) ?? null, [an, rc?.aba]);
  if (erro) return <p className="status-erro">{erro}</p>;
  if (!an || !rc) return <div style={{ marginTop: 8 }}><Esqueleto linhas={4} /><span style={{ fontSize: 12, color: "var(--text-dim)" }}>Abrindo a planilha…</span></div>;

  const set = (p: Partial<Receita>) => { setRc({ ...rc, ...p }); setRes(null); };
  const setCol = (k: Campo, v: string) => { const col = { ...rc.col }; if (v) col[k] = Number(v); else delete col[k]; set({ col }); };
  const cab = aba?.amostra[rc.linhaCab - 1] ?? [];
  const opcoes = Array.from({ length: Math.min(aba?.colunas ?? 0, 26) }, (_, i) => i + 1);
  const rotuloCol = (n: number) => `${letra(n)} · ${(cab[n - 1] || "").slice(0, 16)}`;
  const sel = (valor: number | undefined, onChange: (v: string) => void) => (
    <select value={valor ?? ""} onChange={(e) => onChange(e.target.value)} style={inp}><option value="">—</option>{opcoes.map((n) => <option key={n} value={n}>{rotuloCol(n)}</option>)}</select>
  );
  const usadas = new Map<number, string>(); (Object.entries(rc.col) as [Campo, number][]).forEach(([k, n]) => usadas.set(n, NOMES[k]));

  async function ler() {
    setLendo(true); setErro(null);
    const fd = new FormData(); fd.set("arquivo", arquivo); fd.set("receita", JSON.stringify(rc));
    const r = await fetch("/api/pedidos/generico/ler", { method: "POST", body: fd }); const j = await r.json().catch(() => ({})); setLendo(false);
    if (!r.ok) { setErro(j.error ?? "Erro ao ler."); return; } setRes(j);
  }
  const conflitos = (res?.lojas ?? []).filter((l) => existentes.has(l.loja));
  const faltaAcao = conflitos.some((l) => !acoes[l.loja]);
  const podeImportar = !!res && res.lojas.length > 0 && !faltaAcao && (!!destino || !!modelo.trim()) && (!salvar || !!nomeReceita.trim());

  async function importar() {
    setOcupado(true); setErro(null);
    const fd = new FormData(); fd.set("arquivo", arquivo); fd.set("receita", JSON.stringify(rc)); fd.set("acoes", JSON.stringify(acoes));
    if (destino) fd.set("pedidoId", destino); else { fd.set("modelo", modelo); fd.set("nome", nome); fd.set("colecao", colecao); fd.set("data", data); }
    if (salvar && nomeReceita.trim()) { fd.set("salvarReceita", nomeReceita.trim()); if (!fd.get("modelo")) fd.set("modelo", modelo); }
    const r = await fetch("/api/pedidos/generico/importar", { method: "POST", body: fd }); const j = await r.json().catch(() => ({})); setOcupado(false);
    if (!r.ok) { setErro(j.error ?? "Erro ao gravar."); return; }
    onFim(`Importado: ${j.lojas} loja(s), ${j.pecas.toLocaleString("pt-BR")} peças${j.puladas?.length ? ` (puladas: ${j.puladas.join(", ")})` : ""}.${salvar ? " Configuração guardada para planilhas iguais." : ""}`);
  }

  return (
    <div style={{ marginTop: 10 }}>
      <p style={{ margin: "0 0 8px" }}>
        {an.sugerida?.origem === "salva" ? <>Reconheci uma configuração guardada: <b>{an.sugerida.nomeReceita}</b>. Confira abaixo.</>
          : an.sugerida ? <>Montei uma configuração automática. <b>Confira</b> e ajuste o que estiver errado.</>
          : <>Não consegui adivinhar o formato. Diga abaixo onde estão os dados.</>}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <label>Aba <select value={rc.aba} onChange={(e) => set({ aba: e.target.value, col: {}, de: undefined, ate: undefined, ignorar: [] })} style={inp}>{an.abas.map((a) => <option key={a.nome} value={a.nome}>{a.nome}</option>)}</select></label>
        <label>Formato <select value={rc.formato} onChange={(e) => set({ formato: e.target.value as Formato })} style={inp}>{(Object.keys(FORMATOS) as Formato[]).map((f) => <option key={f} value={f}>{FORMATOS[f]}</option>)}</select></label>
        <label>Linha do cabeçalho <input type="number" min={1} value={rc.linhaCab} onChange={(e) => set({ linhaCab: Math.max(1, Number(e.target.value) || 1) })} style={{ ...inp, width: 56 }} /></label>
      </div>
      {aba && (
        <div style={{ overflow: "auto", maxHeight: 230, border: "1px solid var(--border)", borderRadius: 6, marginBottom: 8 }}>
          <table style={{ borderCollapse: "collapse", fontSize: 11, whiteSpace: "nowrap" }}>
            <thead><tr><th style={{ ...cel, background: "#f3f4f6" }}></th>{opcoes.map((n) => <th key={n} style={{ ...cel, background: usadas.has(n) ? "#dbeafe" : "#f3f4f6" }}>{letra(n)}{usadas.has(n) ? <div style={{ fontWeight: 400, color: "#1d4ed8" }}>{usadas.get(n)}</div> : null}</th>)}</tr></thead>
            <tbody>{aba.amostra.map((l, i) => (
              <tr key={i} style={{ background: i + 1 === rc.linhaCab ? "#fef9c3" : i + 1 < rc.linhaCab ? "#f9fafb" : undefined }}>
                <td style={{ ...cel, color: "var(--text-dim)" }}>{i + 1}</td>{opcoes.map((n) => <td key={n} style={cel}>{l[n - 1]}</td>)}
              </tr>))}</tbody>
          </table>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 6, marginBottom: 8, fontSize: 12 }}>
        {CAMPOS[rc.formato].map((k) => <label key={k}>{NOMES[k]} {sel(rc.col[k], (v) => setCol(k, v))}</label>)}
        {rc.formato !== "loja_linha" && (<>
          <label>{rc.formato === "lojas_colunas" ? "Lojas: da coluna" : "Tamanhos: da coluna"} {sel(rc.de, (v) => set({ de: v ? Number(v) : undefined }))}</label>
          <label>até a coluna {sel(rc.ate, (v) => set({ ate: v ? Number(v) : undefined }))}</label>
          <label>Ignorar colunas (ex.: P, Q) <input defaultValue={(rc.ignorar ?? []).map(letra).join(", ")} onBlur={(e) => set({ ignorar: e.target.value.split(/[,\s;]+/).filter(Boolean).map(deLetra).filter((n) => n > 0) })} style={{ ...inp, width: 90 }} /></label>
        </>)}
      </div>
      {erro && <p className="status-erro">{erro}</p>}
      <BotaoProgresso className="eb" ocupado={lendo} onClick={ler} rotulo="Ler com esta configuração" rotuloOcupado="Lendo…" rotuloPronto="Lido ✓" />
      {res && (
        <div style={{ marginTop: 10 }}>
          <p style={{ margin: "0 0 6px" }}>Li <b>{res.produtos}</b> produto(s), <b>{res.lojas.length}</b> loja(s), <b>{res.pecas.toLocaleString("pt-BR")}</b> peças, <b>{brl(res.valor)}</b> a custo. {res.avisos.map((a) => <span key={a} className="status-erro"> {a}</span>)}</p>
          <div style={{ maxHeight: 200, overflowY: "auto", marginBottom: 8 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead><tr style={{ color: "var(--text-dim)", fontSize: 11, textAlign: "left" }}><th>Loja</th><th style={{ textAlign: "right" }}>Itens</th><th style={{ textAlign: "right" }}>Peças</th><th style={{ textAlign: "right" }}>Valor a custo</th><th style={{ paddingLeft: 12 }}>Se a loja já existe</th></tr></thead>
              <tbody>{res.lojas.map((l) => (
                <tr key={l.loja} style={{ borderTop: "1px solid var(--border)" }}>
                  <td>{l.loja}</td><td style={{ textAlign: "right" }}>{l.produtos}</td><td style={{ textAlign: "right" }}>{l.pecas.toLocaleString("pt-BR")}</td><td style={{ textAlign: "right" }}>{brl(l.valor)}</td>
                  <td style={{ paddingLeft: 12 }}>{existentes.has(l.loja)
                    ? <select value={acoes[l.loja] ?? ""} onChange={(e) => setAcoes({ ...acoes, [l.loja]: e.target.value })} style={inp}><option value="">escolha…</option><option value="substituir">Substituir tudo da loja</option><option value="somar">Somar (complemento)</option><option value="pular">Pular</option></select>
                    : <span style={{ color: "var(--text-dim)" }}>novo</span>}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8, alignItems: "center" }}>
            <select value={destino} onChange={(e) => setDestino(e.target.value)} style={inp}><option value="">Novo pedido</option>{pedidos.map((p) => <option key={p.id} value={p.id}>Adicionar a: {p.nome}</option>)}</select>
            {!destino && (<>
              <input list="modelos-gen" value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="Modelo" style={inp} />
              <datalist id="modelos-gen">{modelos.map((m) => <option key={m} value={m} />)}</datalist>
              <input value={colecao} onChange={(e) => setColecao(e.target.value)} placeholder="Coleção" style={inp} />
              <input value={nome} onChange={(e) => { setNome(e.target.value); setNomeEd(e.target.value.trim() !== ""); }} placeholder="Nome do pedido" style={{ ...inp, minWidth: 240 }} />
              <input type="date" value={data} onChange={(e) => setData(e.target.value)} title="Início da entrega" style={inp} />
            </>)}
          </div>
          <label style={{ display: "block", marginBottom: 8, fontSize: 12 }}><input type="checkbox" checked={salvar} onChange={(e) => setSalvar(e.target.checked)} /> Guardar esta configuração para planilhas iguais{" "}
            {salvar && <input value={nomeReceita} onChange={(e) => setNomeReceita(e.target.value)} placeholder="Nome (ex.: adidas – pedido por loja em colunas)" style={{ ...inp, minWidth: 280 }} />}</label>
          <BotaoProgresso className="eb eb-primario" ocupado={ocupado} disabled={!podeImportar} onClick={importar} rotulo="Importar pedido" rotuloOcupado="Gravando…" rotuloPronto="Importado ✓" />
          {faltaAcao && <span style={{ color: "var(--text-dim)", fontSize: 12, marginLeft: 8 }}>Escolha o que fazer nas lojas que já existem.</span>}
        </div>
      )}
    </div>
  );
}
const inp: React.CSSProperties = { padding: "3px 6px", border: "1px solid var(--border)", borderRadius: 4, fontSize: 12 };
const cel: React.CSSProperties = { padding: "2px 6px", border: "1px solid #e5e7eb", textAlign: "left" };
