"use client";

import { BotaoProgresso } from "@/components/BotaoProgresso";
import { useEffect, useState } from "react";

interface Item {
  nItem: number; cProd: string; ean: string; tamanho?: string; xProd: string; qCom: number; vUnCom: string; pICMS: string;
}
interface Analise {
  original: { chave: string; numero: string; serie: string; emitente: { nome: string }; itens: Item[] };
  loja: { cnpj: string; razaoSocial: string; crt: number; serie: number | null; proximoNumero: number };
  contadorPadrao: string;
  infCplModelo: string;
  producaoLiberada?: boolean;
}
interface Transportadora { cnpj: string; nome: string; ie?: string | null; endereco?: string | null; municipio?: string | null; uf?: string | null }
interface TransporteForm {
  modFrete: string; cnpj: string; nome: string; ie: string; endereco: string; municipio: string; uf: string;
  qtd: string; especie: string; marca: string; numeracao: string; pesoBruto: string; pesoLiquido: string;
}
const TRANSP_VAZIO: TransporteForm = {
  modFrete: "0", cnpj: "", nome: "", ie: "", endereco: "", municipio: "", uf: "",
  qtd: "", especie: "", marca: "", numeracao: "", pesoBruto: "", pesoLiquido: "",
};
interface NotaBusca { id: string; loja: string; fornecedor: string; numero: string; serie: string; valor: number; data: string | null; xmlPendente: boolean }
const cabFiltro: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 5 };
// campo de filtro no cabeçalho: começa pequeno e cresce conforme o texto digitado
const campoCab = (v: string): React.CSSProperties => ({
  width: `${Math.max(3, v.length + 2)}ch`, height: 20, fontSize: 11, padding: "0 4px", fontWeight: 400,
  border: "1px solid var(--border)", borderRadius: 4, background: "#fff", boxSizing: "content-box", minWidth: "3ch",
});
const campoBusca = (w: number): React.CSSProperties => ({
  width: w || undefined, height: 28, fontSize: 12, padding: "0 8px", border: "1px solid #d1d5db", borderRadius: 6, background: "#fff", boxSizing: "border-box",
});
interface Destinatario { cnpj: string; nome: string; ie: string; municipio: string; uf: string }
interface Emissao { id: string; numero: number; serie: number; status: string; cStat: string | null; xMotivo: string | null; ambiente: number }

export default function DevolucaoPage() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [qtds, setQtds] = useState<Record<number, string>>({});
  const [caso, setCaso] = useState("");
  const [infCpl, setInfCpl] = useState<string | null>(null); // null = automático
  const [contador, setContador] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [semLoja, setSemLoja] = useState<Destinatario | null>(null);
  const [novoCrt, setNovoCrt] = useState("1");
  const [novaSerie, setNovaSerie] = useState("");
  const [emissao, setEmissao] = useState<Emissao | null>(null);
  const [homolog, setHomolog] = useState(false);
  const [prog, setProg] = useState<{ pct: number; fase: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [salvarFalhou, setSalvarFalhou] = useState(false);
  const [confirmaProd, setConfirmaProd] = useState<{ loja: string; serie: number | string | null; numero: number | string | null; nf: string; emitente: string; itens: number; valor: string; caso: string } | null>(null);
  const [novoCert, setNovoCert] = useState<File | null>(null);
  const [novaSenha, setNovaSenha] = useState("");
  const [rascunhoId, setRascunhoId] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [comTransporte, setComTransporte] = useState(false);
  const [transp, setTransp] = useState<TransporteForm>(TRANSP_VAZIO);
  const [salvas, setSalvas] = useState<Transportadora[]>([]);

  const [fProd, setFProd] = useState("");
  const [fEan, setFEan] = useState("");
  const [fTam, setFTam] = useState("");
  const [bLoja, setBLoja] = useState("");
  const [bForn, setBForn] = useState("");
  const [bNum, setBNum] = useState("");
  const [resultados, setResultados] = useState<NotaBusca[] | null>(null);

  // busca ao digitar (com pequena espera para não consultar a cada tecla)
  useEffect(() => {
    if (!bLoja.trim() && !bForn.trim() && !bNum.trim()) { setResultados(null); return; }
    const t = setTimeout(async () => {
      const q = new URLSearchParams({ loja: bLoja, fornecedor: bForn, numero: bNum });
      try {
        const r = await fetch(`/api/emissor/notas-origem?${q}`);
        const d = await r.json();
        setResultados(d.notas ?? []);
      } catch { setResultados([]); }
    }, 300);
    return () => clearTimeout(t);
  }, [bLoja, bForn, bNum]);

  async function usarNota(id: string) {
    setCarregando(true); setErro(null);
    try {
      const r = await fetch(`/api/emissor/notas-origem?id=${encodeURIComponent(id)}`);
      const d = await r.json();
      if (!r.ok) { setErro(d.error ?? "Erro ao abrir a nota."); return; }
      const f = new File([d.xml], "nota-original.xml", { type: "application/xml" });
      setResultados(null); setBLoja(""); setBForn(""); setBNum("");
      await analisar(f);
    } finally { setCarregando(false); }
  }

  useEffect(() => {
    fetch("/api/emissor/transportadoras").then((r) => r.json()).then((d) => setSalvas(d.transportadoras ?? [])).catch(() => {});
  }, []);

  function escolherTransportadora(cnpj: string) {
    const t = salvas.find((x) => x.cnpj === cnpj);
    if (!t) return;
    setTransp((a) => ({ ...a, cnpj: t.cnpj, nome: t.nome, ie: t.ie ?? "", endereco: t.endereco ?? "", municipio: t.municipio ?? "", uf: t.uf ?? "" }));
  }

  /** JSON do transporte para o servidor ("" = sem transporte). */
  function transporteJson(): string {
    if (!comTransporte) return "";
    const t = transp;
    return JSON.stringify({
      modFrete: t.modFrete,
      transportadora: { cnpj: t.cnpj, nome: t.nome, ie: t.ie, endereco: t.endereco, municipio: t.municipio, uf: t.uf },
      volumes: { qtd: t.qtd, especie: t.especie, marca: t.marca, numeracao: t.numeracao, pesoBruto: t.pesoBruto, pesoLiquido: t.pesoLiquido },
    });
  }

  // abre um rascunho salvo: /emissor-nfe/devolucao?rascunho=ID
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("rascunho");
    if (!id) return;
    (async () => {
      const res = await fetch(`/api/emissor/rascunhos/${id}`);
      const data = await res.json();
      if (!res.ok) { setErro(data.error ?? "Rascunho não encontrado."); return; }
      const r = data.rascunho;
      const f = new File([r.xmlOriginal], "nota-original.xml", { type: "application/xml" });
      await analisar(f);
      const q: Record<number, string> = {};
      for (const s of r.selecao as { nItem: number; qtd: number }[]) q[s.nItem] = String(s.qtd);
      setQtds(q); setCaso(r.caso ?? ""); setInfCpl(r.infCpl ?? null); setContador(!!r.contador);
      if (r.transporte) {
        const t = r.transporte, tr = t.transportadora ?? {}, v = t.volumes ?? {};
        setComTransporte(true);
        setTransp({
          modFrete: t.modFrete ?? "0", cnpj: tr.cnpj ?? "", nome: tr.nome ?? "", ie: tr.ie ?? "", endereco: tr.endereco ?? "",
          municipio: tr.municipio ?? "", uf: tr.uf ?? "", qtd: v.qtd ? String(v.qtd) : "", especie: v.especie ?? "", marca: v.marca ?? "",
          numeracao: v.numeracao ?? "", pesoBruto: v.pesoBruto ? String(v.pesoBruto) : "", pesoLiquido: v.pesoLiquido ? String(v.pesoLiquido) : "",
        });
      }
      setRascunhoId(r.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function analisar(f: File) {
    setArquivo(f); setAnalise(null); setErro(null); setQtds({}); setCaso(""); setInfCpl(null); setComTransporte(false); setTransp(TRANSP_VAZIO);
    setSemLoja(null); setEmissao(null); setAviso(null); setRascunhoId(null);
    const fd = new FormData();
    fd.set("acao", "analisar"); fd.set("xml", f);
    const res = await fetch("/api/emissor/devolucao", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) { setErro(data.error ?? "Erro."); return; }
    if (data.lojaNaoCadastrada) { setSemLoja(data.destinatario); return; }
    setAnalise(data);
  }

  async function cadastrarLoja() {
    if (!arquivo) return;
    setCarregando(true); setErro(null);
    const fd = new FormData();
    fd.set("xml", arquivo); fd.set("crt", novoCrt); fd.set("serie", novaSerie);
    if (novoCert) { fd.set("certificado", novoCert); fd.set("senha", novaSenha); }
    const res = await fetch("/api/emissor/lojas", { method: "POST", body: fd });
    const data = await res.json();
    setCarregando(false);
    if (!res.ok) { setErro(data.error ?? "Erro ao cadastrar."); return; }
    const av = data.aviso as string | undefined;
    setNovoCert(null); setNovaSenha("");
    await analisar(arquivo);
    if (av) setAviso(av);
  }

  async function salvarRascunho(silencioso = false) {
    if (!arquivo || !analise) return;
    const fd = new FormData();
    fd.set("xml", arquivo); fd.set("selecao", JSON.stringify(selecao)); fd.set("caso", caso);
    fd.set("infCpl", infFinal); fd.set("personalizado", infCpl !== null ? "1" : "0");
    fd.set("contador", contador ? "1" : "0"); fd.set("transporte", transporteJson());
    if (rascunhoId) fd.set("id", rascunhoId);
    if (!silencioso) { setSalvarFalhou(false); setSalvando(true); }
    try {
      const res = await fetch("/api/emissor/rascunhos", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) { if (!silencioso) { setErro(data.error ?? "Erro ao salvar."); setSalvarFalhou(true); } return; }
      setRascunhoId(data.id);
      setAviso("Rascunho salvo — aparece em “Notas emitidas”. Nenhum número foi consumido.");
    } catch {
      if (!silencioso) { setErro("Não consegui salvar o rascunho (sem resposta do servidor)."); setSalvarFalhou(true); }
    } finally {
      if (!silencioso) setSalvando(false);
    }
  }

  async function previaDanfe() {
    if (!arquivo) return;
    await salvarRascunho(true);
    setCarregando(true); setErro(null);
    const fd = new FormData();
    fd.set("acao", "previa-danfe"); fd.set("xml", arquivo); fd.set("caso", caso);
    fd.set("selecao", JSON.stringify(selecao)); fd.set("infCpl", infFinal); fd.set("contador", contador ? "1" : "0"); fd.set("transporte", transporteJson());
    const res = await fetch("/api/emissor/devolucao", { method: "POST", body: fd });
    setCarregando(false);
    if (!res.ok) { setErro((await res.json()).error ?? "Erro."); return; }
    const url = URL.createObjectURL(await res.blob());
    window.open(url, "_blank");
  }

  // Barra de progresso da emissão: estimada (a SEFAZ não informa o andamento); anda devagar perto do fim e só fecha quando o resultado chega.
  useEffect(() => {
    if (!prog || prog.pct >= 100) return;
    const t0 = performance.now();
    const id = setInterval(() => {
      const t = performance.now() - t0;
      const fase = t < 1500 ? "Assinando a nota…" : t < 3500 ? "Enviando à SEFAZ…" : "Aguardando autorização…";
      setProg((p) => (p && p.pct < 100 ? { pct: Math.min(92, 100 * (1 - Math.exp(-t / 3000))), fase } : p));
    }, 150);
    return () => clearInterval(id);
  }, [prog === null, prog !== null && prog.pct >= 100]);

  async function enviar(prod = false, confirmado = false) {
    if (!arquivo || !analise) return;
    if (prod && !confirmado) {
      const valor = analise.original.itens
        .reduce((t, it) => t + Math.round(Number(qtds[it.nItem] || 0) * Number(it.vUnCom) * 100) / 100, 0)
        .toLocaleString("pt-BR", { minimumFractionDigits: 2 });
      // Confirmação em janela própria (a do navegador cortava o texto e exigia rolagem).
      setConfirmaProd({
        loja: analise.loja.razaoSocial, serie: analise.loja.serie, numero: analise.loja.proximoNumero,
        nf: analise.original.numero, emitente: analise.original.emitente.nome, itens: selecao.length, valor, caso: caso.trim() || "(sem case)",
      });
      return;
    }
    setCarregando(true); setErro(null); setEmissao(null);
    setProg({ pct: 2, fase: "Assinando a nota…" });
    const fd = new FormData();
    fd.set("acao", "enviar"); fd.set("xml", arquivo); fd.set("ambiente", prod ? "1" : "2");
    fd.set("selecao", JSON.stringify(selecao)); fd.set("infCpl", infFinal); fd.set("caso", caso);
    fd.set("contador", contador ? "1" : "0"); fd.set("transporte", transporteJson());
    if (rascunhoId) fd.set("rascunhoId", rascunhoId);
    // Sem resposta do servidor (queda, reinício, 502): não deixa a tela presa em "Aguarde...".
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 110_000);
    try {
      const res = await fetch("/api/emissor/devolucao", { method: "POST", body: fd, signal: ctrl.signal });
      const data = await res.json();
      if (!res.ok) { setErro(data.error ?? "Erro."); return; }
      setEmissao(data.emissao);
      if (data.emissao?.status === "AUTORIZADA") { setRascunhoId(null); setAviso(null); }
    } catch {
      setErro("O servidor não respondeu. Antes de tentar de novo, confira em “Notas emitidas” se a nota foi gerada (use Consultar se estiver sem resposta).");
    } finally {
      clearTimeout(t);
      setProg((p) => (p ? { pct: 100, fase: "Concluído" } : p));
      setTimeout(() => setProg(null), 500);
      setCarregando(false);
    }
  }

  // Sem case: tira o trecho ".CASE: {CASE}" do texto automático (o texto continua editável).
  const infAuto = analise
    ? caso.trim()
      ? analise.infCplModelo.replace("{CASE}", caso)
      : analise.infCplModelo.replace(/\.?\s*CASE:\s*\{CASE\}/, ".")
    : "";
  const infFinal = infCpl ?? infAuto;
  const selecao = analise
    ? analise.original.itens
        .map((it) => ({ nItem: it.nItem, qtd: Number(qtds[it.nItem] || 0) }))
        .filter((s) => s.qtd > 0)
    : [];

  const norm = (x: string) => x.toLowerCase().trim();
  const itensVisiveis = analise
    ? analise.original.itens.filter(
        (it) =>
          (!fProd.trim() || norm(`${it.xProd} ${it.cProd}`).includes(norm(fProd))) &&
          (!fEan.trim() || it.ean.includes(fEan.trim())) &&
          (!fTam.trim() || norm(it.tamanho ?? "").includes(norm(fTam)))
      )
    : [];
  const filtrando = !!(fProd.trim() || fEan.trim() || fTam.trim());
  // total considera TODAS as linhas com quantidade, inclusive as ocultas pelo filtro
  const totalPecas = selecao.reduce((t, s) => t + s.qtd, 0);
  const totalValor = analise
    ? analise.original.itens.reduce((t, it) => t + Math.round(Number(qtds[it.nItem] || 0) * Number(it.vUnCom) * 100) / 100, 0)
    : 0;

  const pronto = analise && selecao.length > 0 && analise.loja.serie != null; // case é opcional (outros fornecedores não têm)

  return (
    <div>
      <div className="card" style={{ marginBottom: 16, padding: "10px 14px" }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "#6b7280" }}>Nota original:</span>
          <input value={bLoja} onChange={(e) => setBLoja(e.target.value)} placeholder="Loja" style={campoBusca(170)} />
          <input value={bForn} onChange={(e) => setBForn(e.target.value)} placeholder="Fornecedor" style={campoBusca(150)} />
          <input value={bNum} onChange={(e) => setBNum(e.target.value)} placeholder="Nº NF" style={campoBusca(80)} />
          <span style={{ fontSize: 12, color: "#6b7280", marginLeft: "auto" }}>ou</span>
          <label style={{ ...campoBusca(0), width: "auto", cursor: "pointer", display: "inline-flex", alignItems: "center", padding: "0 10px" }}>
            Subir XML
            <input type="file" accept=".xml" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && analisar(e.target.files[0])} />
          </label>
        </div>
        {resultados && (
          resultados.length === 0 ? (
            <p style={{ fontSize: 12, color: "#6b7280", margin: "8px 0 0" }}>Nenhuma nota encontrada.</p>
          ) : (
            <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse", tableLayout: "fixed", marginTop: 8 }}>
              <colgroup><col style={{ width: "30%" }} /><col style={{ width: "20%" }} /><col style={{ width: "12%" }} /><col style={{ width: "13%" }} /><col style={{ width: "11%" }} /><col style={{ width: "14%" }} /></colgroup>
              <thead>
                <tr style={{ color: "#6b7280", textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>
                  <th style={{ padding: "3px 4px", fontWeight: 400 }}>Loja</th><th style={{ fontWeight: 400 }}>Fornecedor</th><th style={{ fontWeight: 400 }}>Nº-série</th>
                  <th style={{ fontWeight: 400 }}>Data</th><th style={{ fontWeight: 400, textAlign: "right" }}>Valor</th><th />
                </tr>
              </thead>
              <tbody>
                {resultados.map((n) => (
                  <tr key={n.id} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "5px 4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={n.loja}>{n.loja}</td>
                    <td style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={n.fornecedor}>{n.fornecedor}</td>
                    <td>{n.numero}-{n.serie}</td>
                    <td>{n.data ? new Date(n.data).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}</td>
                    <td style={{ textAlign: "right" }}>{n.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                    <td style={{ textAlign: "right" }}>
                      {n.xmlPendente ? <span style={{ fontSize: 11, color: "#b45309" }}>XML pendente</span>
                        : <button type="button" disabled={carregando} onClick={() => usarNota(n.id)} style={{ height: 22, fontSize: 11, padding: "0 10px", cursor: "pointer" }}>Usar</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}
        {resultados && resultados.length === 5 && <div style={{ fontSize: 11, color: "#6b7280", marginTop: 6 }}>Mostrando as 5 mais recentes. Digite mais para refinar.</div>}
      </div>
      {erro && !analise && <p className="status-erro">{erro}</p>}
      {aviso && !analise && <p style={{ fontSize: 13 }}>{aviso}</p>}

      {semLoja && (
        <div className="card" style={{ marginBottom: 16, fontSize: 14 }}>
          <p style={{ marginTop: 0 }}>
            <b>Loja ainda não cadastrada:</b> {semLoja.nome} — CNPJ {semLoja.cnpj}, IE {semLoja.ie}, {semLoja.municipio}/{semLoja.uf}.
            Os dados de endereço vêm da própria nota. Falta você informar o regime e a série:
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Regime</label>
              <select value={novoCrt} onChange={(e) => setNovoCrt(e.target.value)} style={{ padding: 6 }}>
                <option value="1">Simples Nacional (CRT 1)</option>
                <option value="3">Regime normal (CRT 3)</option>
              </select>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Série própria (opcional agora)</label>
              <input value={novaSerie} inputMode="numeric" onChange={(e) => setNovaSerie(e.target.value.replace(/\D/g, ""))} style={{ width: 90, padding: 6 }} />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Certificado A1 (.pfx) — opcional agora</label>
              <input type="file" accept=".pfx,.p12" onChange={(e) => setNovoCert(e.target.files?.[0] ?? null)} />
            </div>
            {novoCert && (
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Senha do certificado</label>
                <input type="password" value={novaSenha} autoComplete="off"
                  onChange={(e) => setNovaSenha(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !carregando && cadastrarLoja()}
                  style={{ width: 160, padding: 6 }} />
              </div>
            )}
            <button className="btn" disabled={carregando} onClick={cadastrarLoja}>Cadastrar esta loja</button>
          </div>
          <p style={{ fontSize: 12, color: "var(--text-dim)", marginBottom: 0 }}>
            Se não enviar o certificado agora, envie depois em “Lojas e certificados”.
          </p>
        </div>
      )}

      {analise && (
        <>
          <div className="card" style={{ marginBottom: 16, fontSize: 14 }}>
            <div><b>Nota original:</b> {analise.original.emitente.nome} — NF {analise.original.numero} (série {analise.original.serie})</div>
            <div><b>Loja emitente da devolução:</b> {analise.loja.razaoSocial} — {analise.loja.crt === 3 ? "Regime normal (CRT 3)" : "Simples (CRT 1)"}</div>
            <div>
              <b>Numeração:</b>{" "}
              {analise.loja.serie == null ? (
                <span className="status-erro">série própria não definida — defina em “Lojas e certificados”</span>
              ) : (
                <>série {analise.loja.serie}, nº {analise.loja.proximoNumero}</>
              )}
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflowX: "auto", marginBottom: 16 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--text-dim)", fontSize: 11 }}>
                  <th style={th}><span style={cabFiltro}>Produto<input value={fProd} onChange={(e) => setFProd(e.target.value)} aria-label="Filtrar produto ou referência" style={campoCab(fProd)} /></span></th>
                  <th style={th}><span style={cabFiltro}>EAN<input value={fEan} onChange={(e) => setFEan(e.target.value)} aria-label="Filtrar EAN" style={campoCab(fEan)} /></span></th>
                  <th style={th}><span style={cabFiltro}>Tam.<input value={fTam} onChange={(e) => setFTam(e.target.value)} aria-label="Filtrar tamanho" style={campoCab(fTam)} /></span></th>
                  <th style={{ ...th, textAlign: "right" }}>Qtd</th>
                  <th style={{ ...th, textAlign: "right" }}>Unit.</th>
                  <th style={{ ...th, textAlign: "right" }}>ICMS</th>
                  <th style={th}>Devolver</th>
                </tr>
              </thead>
              <tbody>
                {itensVisiveis.map((it) => (
                  <tr key={it.nItem} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      {it.xProd} <span style={{ color: "var(--text-dim)", fontSize: 11 }}>{it.cProd}</span>
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{it.ean}</td>
                    <td style={{ ...td, whiteSpace: "nowrap", fontWeight: 600 }}>{it.tamanho ?? ""}</td>
                    <td style={{ ...td, textAlign: "right" }}>{it.qCom}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{Number(it.vUnCom).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td style={{ ...td, textAlign: "right" }}>{Number(it.pICMS)}%</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      <input
                        inputMode="numeric" value={qtds[it.nItem] ?? ""} placeholder="0"
                        onChange={(e) => {
                          const n = Math.min(it.qCom, Number(e.target.value.replace(/\D/g, "") || 0));
                          setQtds({ ...qtds, [it.nItem]: n ? String(n) : "" });
                        }}
                        style={{ width: 52, height: 24, padding: "0 6px", fontSize: 12, border: "1px solid var(--border)", borderRadius: 5 }}
                      />
                      <button type="button" className="eb" style={{ height: 24, padding: "0 8px", fontSize: 11, marginLeft: 4 }}
                        onClick={() => setQtds({ ...qtds, [it.nItem]: String(it.qCom) })}>tudo</button>
                    </td>
                  </tr>
                ))}
                {itensVisiveis.length === 0 && (
                  <tr><td colSpan={7} style={{ ...td, color: "var(--text-dim)" }}>Nenhum item com esse filtro.</td></tr>
                )}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: "2px solid var(--border)", fontWeight: 600 }}>
                  <td style={td} colSpan={3}>
                    Total a devolver
                    {filtrando && (
                      <span style={{ fontWeight: 400, color: "var(--text-dim)", marginLeft: 8 }}>
                        (mostrando {itensVisiveis.length} de {analise.original.itens.length} linhas — o total inclui as linhas ocultas){" "}
                        <button type="button" className="eb" style={{ height: 22, padding: "0 8px", fontSize: 11 }}
                          onClick={() => { setFProd(""); setFEan(""); setFTam(""); }}>limpar filtros</button>
                      </span>
                    )}
                  </td>
                  <td style={{ ...td, textAlign: "right" }}>{totalPecas}</td>
                  <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }} colSpan={2}>R$ {totalValor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td style={td}>{selecao.length} linha(s)</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="field">
              <label>Nº do case (processo aberto no site do fornecedor) — opcional, deixe em branco se o fornecedor não tem</label>
              <input value={caso} onChange={(e) => setCaso(e.target.value.replace(/\D/g, ""))} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6 }} />
            </div>
            <div className="field">
              <label>Informações complementares {infCpl !== null && <a href="#" onClick={(e) => { e.preventDefault(); setInfCpl(null); }}>(voltar ao texto automático)</a>}</label>
              <textarea rows={3} value={infFinal} onChange={(e) => setInfCpl(e.target.value)} style={{ width: "100%", padding: 8, border: "1px solid var(--border)", borderRadius: 6 }} />
            </div>
            <label style={{ fontSize: 14 }}>
              <input type="checkbox" checked={contador} onChange={(e) => setContador(e.target.checked)} /> Autorizar o escritório de contabilidade a baixar o XML (CNPJ {analise.contadorPadrao})
            </label>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 14 }}>
              <input type="checkbox" checked={comTransporte} onChange={(e) => setComTransporte(e.target.checked)} /> A mercadoria será enviada ao fornecedor (informar transporte e volumes)
            </label>
            {comTransporte && (
              <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 10, fontSize: 13 }}>
                <div className="field" style={{ gridColumn: "span 3", marginBottom: 0 }}>
                  <label>Transportadora já usada</label>
                  <select value="" onChange={(e) => escolherTransportadora(e.target.value)} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }}>
                    <option value="">{salvas.length ? "— escolher para preencher —" : "(nenhuma salva ainda — será salva ao emitir)"}</option>
                    {salvas.map((t) => <option key={t.cnpj} value={t.cnpj}>{t.nome} — {t.cnpj}</option>)}
                  </select>
                </div>
                <div className="field" style={{ gridColumn: "span 3", marginBottom: 0 }}>
                  <label>Frete por conta de</label>
                  <select value={transp.modFrete} onChange={(e) => setTransp({ ...transp, modFrete: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }}>
                    <option value="0">0 - Remetente (nós pagamos)</option>
                    <option value="1">1 - Destinatário (fornecedor paga)</option>
                    <option value="2">2 - Terceiros</option>
                    <option value="3">3 - Transporte próprio (remetente)</option>
                    <option value="4">4 - Transporte próprio (destinatário)</option>
                    <option value="9">9 - Sem frete</option>
                  </select>
                </div>
                <div className="field" style={{ gridColumn: "span 2", marginBottom: 0 }}><label>CNPJ/CPF da transportadora</label>
                  <input value={transp.cnpj} inputMode="numeric" onChange={(e) => setTransp({ ...transp, cnpj: e.target.value.replace(/\D/g, "") })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 3", marginBottom: 0 }}><label>Nome / razão social</label>
                  <input value={transp.nome} onChange={(e) => setTransp({ ...transp, nome: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 1", marginBottom: 0 }}><label>IE</label>
                  <input value={transp.ie} onChange={(e) => setTransp({ ...transp, ie: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 3", marginBottom: 0 }}><label>Endereço</label>
                  <input value={transp.endereco} onChange={(e) => setTransp({ ...transp, endereco: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 2", marginBottom: 0 }}><label>Município</label>
                  <input value={transp.municipio} onChange={(e) => setTransp({ ...transp, municipio: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 1", marginBottom: 0 }}><label>UF</label>
                  <input value={transp.uf} maxLength={2} onChange={(e) => setTransp({ ...transp, uf: e.target.value.toUpperCase() })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 1", marginBottom: 0 }}><label>Qtd. volumes</label>
                  <input value={transp.qtd} inputMode="numeric" onChange={(e) => setTransp({ ...transp, qtd: e.target.value.replace(/\D/g, "") })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 2", marginBottom: 0 }}><label>Espécie</label>
                  <input value={transp.especie} placeholder="Caixa(s)" onChange={(e) => setTransp({ ...transp, especie: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 1", marginBottom: 0 }}><label>Marca</label>
                  <input value={transp.marca} onChange={(e) => setTransp({ ...transp, marca: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 1", marginBottom: 0 }}><label>Numeração</label>
                  <input value={transp.numeracao} onChange={(e) => setTransp({ ...transp, numeracao: e.target.value })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 1", marginBottom: 0 }}><label>Peso bruto (kg)</label>
                  <input value={transp.pesoBruto} inputMode="decimal" onChange={(e) => setTransp({ ...transp, pesoBruto: e.target.value.replace(/[^\d.,]/g, "") })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <div className="field" style={{ gridColumn: "span 1", marginBottom: 0 }}><label>Peso líquido (kg)</label>
                  <input value={transp.pesoLiquido} inputMode="decimal" onChange={(e) => setTransp({ ...transp, pesoLiquido: e.target.value.replace(/[^\d.,]/g, "") })} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 6, width: "100%" }} /></div>
                <p style={{ gridColumn: "span 6", fontSize: 12, color: "var(--text-dim)", margin: 0 }}>
                  Tudo opcional. Ao emitir, a transportadora fica salva para as próximas notas.
                </p>
              </div>
            )}
          </div>

          <div className="eb-barra">
            {prog && (
              <div className="eb-prog" role="progressbar" aria-valuenow={Math.round(prog.pct)} aria-valuemin={0} aria-valuemax={100}>
                <div className="eb-prog-txt">{prog.fase}</div>
                <div className="eb-prog-trilho"><div className="eb-prog-fill" style={{ width: `${prog.pct}%` }} /></div>
              </div>
            )}
            {(aviso || erro) && (
              <div className="eb-barra-msg">
                {aviso && <p style={{ fontSize: 13, margin: 0 }}>{aviso}</p>}
                {erro && <p className="status-erro" style={{ margin: 0 }}>{erro}</p>}
              </div>
            )}
            {emissao && (
              <div className={"eb-resultado " + (emissao.status === "AUTORIZADA" ? "eb-res-ok" : "eb-res-erro")}>
                <div className="eb-res-txt">
                  <b style={{ color: emissao.status === "AUTORIZADA" ? "#15803d" : "#dc2626" }}>
                    {emissao.status === "INCERTA" ? "SEM RESPOSTA" : emissao.status}
                  </b>
                  {emissao.ambiente === 2 && <span className="eb-homolog-tag">HOMOLOG.</span>}
                  <div className="eb-res-det">NF série {emissao.serie} nº {emissao.numero} · {emissao.cStat} {emissao.xMotivo}</div>
                </div>
                <div className="eb-acoes">
                  {emissao.status === "AUTORIZADA" && (
                    <>
                      <a className="eb" href={`/api/emissor/emissoes/${emissao.id}?tipo=danfe&ver=1`} target="_blank" rel="noreferrer">Ver</a>
                      <a className="eb" href={`/api/emissor/emissoes/${emissao.id}?tipo=danfe`}>PDF</a>
                    </>
                  )}
                  <a className="eb" href={`/api/emissor/emissoes/${emissao.id}?tipo=xml`}>XML</a>
                </div>
              </div>
            )}
            <div className="eb-linha">
              <div className="eb-lado">
                {analise.producaoLiberada && (
                  <label className="eb-homolog">
                    <input type="checkbox" checked={homolog} onChange={(e) => setHomolog(e.target.checked)} />
                    Homologação
                  </label>
                )}
                {(homolog || !analise.producaoLiberada) && (
                  <button className="eb eb-primario" disabled={!pronto || carregando} onClick={() => enviar(false)}>
                    {carregando ? "Aguarde..." : "Enviar (homologação)"}
                  </button>
                )}
              </div>
              <div className="eb-centro">
                <button className="eb" disabled={!pronto || carregando} onClick={previaDanfe}>Prévia do DANFE</button>
                <BotaoProgresso className="eb" ocupado={salvando} falhou={salvarFalhou} disabled={!analise || selecao.length === 0 || carregando}
                  onClick={() => salvarRascunho(false)} rotulo="Salvar rascunho" rotuloPronto="Salvo ✓" />
                {analise.producaoLiberada && (
                  <button className="eb eb-emitir" disabled={!pronto || carregando || homolog}
                    title={homolog ? "Desmarque Homologação para emitir em produção" : undefined}
                    onClick={() => enviar(true)}>
                    {carregando ? "Aguarde..." : "Emitir NF-e"}
                  </button>
                )}
              </div>
              <div className="eb-lado eb-lado-dir">
                <span style={{ fontSize: 13, color: "var(--text-dim)" }}>{selecao.length} item(ns)</span>
              </div>
            </div>
          </div>
        </>
      )}
      {confirmaProd && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60, padding: 12 }}
          onClick={() => setConfirmaProd(null)}>
          <div className="card" role="dialog" aria-modal="true" aria-label="Confirmar emissão da NF-e" style={{ width: 520, maxWidth: "100%", margin: 0 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 10px", color: "#b91c1c" }}>Emitir NF-e REAL (com valor fiscal)?</h3>
            <table style={{ width: "100%", fontSize: 14, borderCollapse: "collapse" }}>
              <tbody>
                {([
                  ["Loja", confirmaProd.loja],
                  ["Série / nº", `${confirmaProd.serie ?? "?"} / ${confirmaProd.numero ?? "?"}`],
                  ["Referente à NF", `${confirmaProd.nf} da ${confirmaProd.emitente}`],
                  ["Itens", `${confirmaProd.itens} item(ns)`],
                  ["Valor aproximado", `R$ ${confirmaProd.valor}`],
                  ["Case", confirmaProd.caso],
                ] as [string, string][]).map(([r, v]) => (
                  <tr key={r}>
                    <td style={{ padding: "4px 10px 4px 0", color: "#6b7280", whiteSpace: "nowrap", verticalAlign: "top" }}>{r}</td>
                    <td style={{ padding: "4px 0", fontWeight: 600 }}>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ fontSize: 13, color: "#6b7280", margin: "10px 0 14px" }}>Só pode ser desfeita por cancelamento (normalmente até 24 h).</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="eb" autoFocus onClick={() => setConfirmaProd(null)}>Voltar</button>
              <button type="button" className="eb eb-emitir" onClick={() => { setConfirmaProd(null); enviar(true, true); }}>Emitir NF-e</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const th: React.CSSProperties = { padding: "6px 10px", fontWeight: 600 };
const td: React.CSSProperties = { padding: "3px 10px", verticalAlign: "middle" };
