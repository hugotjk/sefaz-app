import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { recalcularPedido } from "@/lib/pedido-gravar";

const n = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Edita dados do produto: { ref?, descricao?, cor?, grupoProduto?, custo?, pdv? } */
export async function PATCH(req: Request, { params }: { params: { id: string; pid: string } }) {
  const b = await req.json().catch(() => ({}));
  const atual = await prisma.pedidoProduto.findFirst({ where: { id: params.pid, pedidoId: params.id }, select: { id: true } });
  if (!atual) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
  const data: Record<string, unknown> = {};
  if (typeof b.ref === "string") {
    const ref = b.ref.trim();
    if (!ref) return NextResponse.json({ error: "A referência não pode ficar vazia." }, { status: 400 });
    if (await prisma.pedidoProduto.findFirst({ where: { pedidoId: params.id, ref, id: { not: params.pid } }, select: { id: true } })) return NextResponse.json({ error: "Já existe outro produto com essa referência." }, { status: 409 });
    data.ref = ref;
  }
  for (const k of ["descricao", "cor", "grupoProduto"] as const) if (typeof b[k] === "string") data[k] = b[k].trim() || null;
  if ("custo" in b) data.custo = n(b.custo);
  if ("pdv" in b) data.pdv = n(b.pdv);
  await prisma.pedidoProduto.update({ where: { id: params.pid }, data });
  await recalcularPedido(params.id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_: Request, { params }: { params: { id: string; pid: string } }) {
  const r = await prisma.pedidoProduto.deleteMany({ where: { id: params.pid, pedidoId: params.id } });
  if (!r.count) return NextResponse.json({ error: "Produto não encontrado." }, { status: 404 });
  await recalcularPedido(params.id);
  return NextResponse.json({ ok: true });
}
