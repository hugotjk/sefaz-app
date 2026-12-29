import { NextRequest, NextResponse } from "next/server";
import { analisarPlanilha } from "@/lib/pedido-importar";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Lê a planilha e devolve o que reconheceu (sem gravar nada). */
export async function POST(req: NextRequest) {
  const fd = await req.formData();
  const arq = fd.get("arquivo");
  if (!(arq instanceof File)) return NextResponse.json({ error: "Envie a planilha (.xlsx)." }, { status: 400 });
  if (!/\.xlsx$/i.test(arq.name)) return NextResponse.json({ error: "Use o formato .xlsx." }, { status: 400 });
  try {
    const a = await analisarPlanilha(Buffer.from(await arq.arrayBuffer()));
    const fornecedores = (await prisma.pedido.findMany({ distinct: ["fornecedor"], select: { fornecedor: true }, orderBy: { fornecedor: "asc" } })).map((f) => f.fornecedor);
    return NextResponse.json({
      layout: a.layout, abas: a.abasLidas, grupos: a.grupos, tamanhos: a.tamanhos, lojas: a.lojas, avisos: a.avisos,
      totalProdutos: a.produtos.length, totalPecasGrupo: a.totalPecas, fornecedores,
      amostra: a.produtos.slice(0, 5).map((p) => ({ ref: p.ref, descricao: p.descricao, cor: p.cor, custo: p.custo, pdv: p.pdv, qtd: p.qtd })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: `Não consegui ler a planilha: ${e?.message ?? e}` }, { status: 400 });
  }
}
