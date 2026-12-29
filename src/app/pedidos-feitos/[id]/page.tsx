"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Esqueleto } from "@/components/Esqueleto";

interface Q { loja: string; grupo: string | null; tamanhos: Record<string, number>; total: number }
interface Prod { id: string; ref: string; descricao: string | null; cor: string | null; grupoProduto: string | null; custo: number | null; pdv: number | null; qtds: Q[] }

const brl = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export default function PedidoDetalhe({ params }: { params: { id: string } }) {
  const [d, setD] = useState<{ pedido: any; produtos: Prod[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  useEffect(() => { fetch(`/api/pedidos/${params.id}`).then(async (r) => { const j = await r.json(); r.ok ? setD(j) : setErro(j.error); }).catch((e) => setErro(String(e))); }, [params.id]);

  const grupos = useMemo(() => Array.from(new Set((d?.produtos ?? []).flatMap((p) => p.qtds.map((q) => q.grupo ?? "—")))).sort(), [d]);
  const t = busca.trim().toLowerCase();
  const vis = (d?.produtos ?? []).filter((p) => !t || [p.ref, p.descricao, p.cor, p.grupoProduto].some((x) => (x ?? "").toLowerCase().includes(t)));
  const th: React.CSSProperties = { padding: "6px 8px", fontWeight: 600 }; const td: React.CSSProperties = { padding: "5px 8px" };

  if (erro) return <p className="status-erro">{erro}</p>;
  if (!d) return <Esqueleto linhas={8} />;
  const pc = (p: Prod, g: string) => p.qtds.filter((q) => (q.grupo ?? "—") === g).reduce((a, q) => a + q.total, 0);
  const lojasDoGrupo = (g: string) => new Set(d.produtos.flatMap((p) => p.qtds.filter((q) => (q.grupo ?? "—") === g).map((q) => q.loja))).size;
  return (
    <div>
      <p style={{ margin: "0 0 4px" }}><Link href="/pedidos-feitos">← Pedidos feitos</Link></p>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>{d.pedido.nome}</h1>
        <span style={{ color: "var(--text-dim)", fontSize: 13 }}>{d.pedido.fornecedor}{d.pedido.colecao ? ` · ${d.pedido.colecao}` : ""} · {d.pedido.totalPecas.toLocaleString("pt-BR")} peças · {brl(d.pedido.totalValor)} a custo</span>
        <input placeholder="Buscar referência, descrição ou cor" value={busca} onChange={(e) => setBusca(e.target.value)}
          style={{ marginLeft: "auto", padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 260 }} />
      </div>
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="tabela-notas" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead><tr style={{ textAlign: "left", color: "var(--text-dim)", fontSize: 11 }}>
            <th style={th}>Referência</th><th style={th}>Descrição</th><th style={th}>Cor</th><th style={th}>Grupo</th><th style={{ ...th, textAlign: "right" }}>Custo</th><th style={{ ...th, textAlign: "right" }}>PDV</th>
            {grupos.map((g) => <th key={g} style={{ ...th, textAlign: "right" }} title={`${lojasDoGrupo(g)} lojas`}>{g} (por loja)</th>)}
          </tr></thead>
          <tbody>
            {vis.map((p) => (
              <tr key={p.id} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={td}>{p.ref}</td><td style={td}>{p.descricao}</td><td style={td}>{p.cor}</td><td style={td}>{p.grupoProduto}</td>
                <td style={{ ...td, textAlign: "right" }}>{brl(p.custo)}</td><td style={{ ...td, textAlign: "right" }}>{brl(p.pdv)}</td>
                {grupos.map((g) => {
                  const q = p.qtds.find((x) => (x.grupo ?? "—") === g);
                  return <td key={g} style={{ ...td, textAlign: "right" }} title={q ? `${pc(p, g)} peças no grupo` : ""}>{q ? Object.entries(q.tamanhos).map(([t, n]) => `${t}:${n}`).join(" ") : ""}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
