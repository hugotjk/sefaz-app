"use client";

import { useEffect, useState } from "react";
import { Esqueleto } from "@/components/Esqueleto";

interface Ped { id: string; fornecedor: string; nome: string; colecao: string | null; dataPedido: string | null; totalPecas: number; totalValor: number; arquivoNome: string | null }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function PedidosFeitosPage() {
  const [lista, setLista] = useState<Ped[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");

  useEffect(() => {
    fetch("/api/pedidos?status=FEITO").then((r) => r.json()).then((d) => setLista(d.pedidos ?? [])).catch((e) => setErro(String(e.message ?? e)));
  }, []);

  const t = busca.trim().toLowerCase();
  const vis = (lista ?? []).filter((p) => !t || [p.fornecedor, p.nome, p.colecao].some((x) => (x ?? "").toLowerCase().includes(t)));

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Pedidos feitos</h1>
        <input placeholder="Buscar fornecedor, pedido ou coleção" value={busca} onChange={(e) => setBusca(e.target.value)}
          style={{ marginLeft: "auto", padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 260 }} />
      </div>
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        {erro ? <p className="status-erro" style={{ padding: 12 }}>{erro}</p>
          : lista === null ? <div style={{ padding: 12 }}><Esqueleto linhas={5} /></div>
          : vis.length === 0 ? <p style={{ padding: 16, color: "var(--text-dim)" }}>{lista.length === 0 ? "Nenhum pedido importado ainda." : "Nenhum pedido encontrado."}</p>
          : (
            <table className="tabela-notas" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead><tr style={{ textAlign: "left", color: "var(--text-dim)", fontSize: 11 }}>
                <th style={{ padding: "6px 8px" }}>Fornecedor</th><th style={{ padding: "6px 8px" }}>Pedido</th><th style={{ padding: "6px 8px" }}>Coleção</th>
                <th style={{ padding: "6px 8px" }}>Data</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Peças</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Valor</th>
              </tr></thead>
              <tbody>
                {vis.map((p) => (
                  <tr key={p.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "5px 8px" }}>{p.fornecedor}</td><td style={{ padding: "5px 8px" }}>{p.nome}</td><td style={{ padding: "5px 8px" }}>{p.colecao ?? "—"}</td>
                    <td style={{ padding: "5px 8px" }}>{p.dataPedido ? new Date(p.dataPedido).toLocaleDateString("pt-BR") : "—"}</td>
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
