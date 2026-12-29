import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** Adiciona um produto ao pedido: { ref, descricao?, cor?, grupoProduto?, custo?, pdv? } */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  const ref = String(b.ref ?? "").trim();
  if (!ref) return NextResponse.json({ error: "Informe a referência." }, { status: 400 });
  if (await prisma.pedidoProduto.findFirst({ where: { pedidoId: params.id, ref }, select: { id: true } })) return NextResponse.json({ error: "Essa referência já está no pedido." }, { status: 409 });
  const n = (v: unknown) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const p = await prisma.pedidoProduto.create({ data: { pedidoId: params.id, ref, descricao: String(b.descricao ?? "").trim() || null, cor: String(b.cor ?? "").trim() || null, grupoProduto: String(b.grupoProduto ?? "").trim() || null, custo: n(b.custo), pdv: n(b.pdv) } });
  return NextResponse.json({ id: p.id });
}
