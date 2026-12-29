import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { recalcularPedido } from "@/lib/pedido-gravar";

/** Define a quantidade de uma loja num produto: { produtoId, loja, grupo?, tamanhos: {P: 2, M: 4} }. Total zero apaga a linha. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  const loja = String(b.loja ?? "").trim().toUpperCase();
  if (!b.produtoId || !loja) return NextResponse.json({ error: "Informe o produto e a loja." }, { status: 400 });
  if (!(await prisma.pedidoProduto.findFirst({ where: { id: b.produtoId, pedidoId: params.id }, select: { id: true } }))) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
  const tam: Record<string, number> = {};
  for (const [k, v] of Object.entries(b.tamanhos ?? {})) { const q = Math.round(Number(v)); if (q > 0) tam[k] = q; }
  const total = Object.values(tam).reduce((a, c) => a + c, 0);
  const atual = await prisma.pedidoQtd.findFirst({ where: { pedidoProdutoId: b.produtoId, loja }, select: { id: true, grupo: true } });
  if (!total) { if (atual) await prisma.pedidoQtd.delete({ where: { id: atual.id } }); }
  else if (atual) await prisma.pedidoQtd.update({ where: { id: atual.id }, data: { tamanhos: tam, total, ...(b.grupo ? { grupo: String(b.grupo).toUpperCase() } : {}) } });
  else await prisma.pedidoQtd.create({ data: { pedidoProdutoId: b.produtoId, loja, grupo: b.grupo ? String(b.grupo).toUpperCase() : null, tamanhos: tam, total } });
  await recalcularPedido(params.id);
  return NextResponse.json({ ok: true, total });
}
