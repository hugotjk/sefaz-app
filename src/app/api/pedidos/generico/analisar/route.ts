import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { abrirPlanilha, melhorPalpite, assinatura, lerComReceita, type Receita } from "@/lib/pedido-generico";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const COLS_PREVIA = 26, LINHAS_PREVIA = 40;

/** Abre a planilha e devolve: prévia de cada aba + a melhor configuração (receita salva > palpite automático). */
export async function POST(req: NextRequest) {
  const fd = await req.formData(); const arq = fd.get("arquivo");
  if (!(arq instanceof File)) return NextResponse.json({ error: "Envie a planilha (.xlsx)." }, { status: 400 });
  try {
    const abas = await abrirPlanilha(Buffer.from(await arq.arrayBuffer()));
    const previa = abas.map((a) => ({
      nome: a.nome, linhas: a.rows.length, colunas: a.ncol,
      amostra: a.rows.slice(0, LINHAS_PREVIA).map((r) => r.slice(0, COLS_PREVIA).map((v) => (v == null ? "" : String(v).slice(0, 28)))),
    }));
    // receita salva cujo cabeçalho bate com a aba
    let sugerida: { receita: Receita; origem: "salva" | "automatico"; nomeReceita?: string } | null = null;
    const salvas = await prisma.pedidoReceita.findMany({ orderBy: { updatedAt: "desc" } });
    for (const s of salvas) {
      const m = s.mapeamento as any; const rc: Receita | undefined = m?.receita; if (!rc) continue;
      const aba = abas.find((a) => a.nome === rc.aba); if (!aba) continue;
      if (assinatura(aba, rc.linhaCab) === m.assinatura) { sugerida = { receita: rc, origem: "salva", nomeReceita: s.nome }; break; }
    }
    if (!sugerida) { const p = melhorPalpite(abas); if (p) sugerida = { receita: p.receita, origem: "automatico" }; }
    const leitura = sugerida ? (() => { const a = abas.find((x) => x.nome === sugerida!.receita.aba)!; const l = lerComReceita(a, sugerida!.receita); return { pecas: l.pecas, valor: l.valor, produtos: l.produtos, lojas: l.lojas.map((x) => ({ loja: x.loja, produtos: x.produtos.length, pecas: x.pecas, valor: x.valor })), avisos: l.avisos }; })() : null;
    return NextResponse.json({ abas: previa, sugerida, leitura });
  } catch (e: any) { return NextResponse.json({ error: `Não consegui abrir a planilha: ${e?.message ?? e}` }, { status: 400 }); }
}
