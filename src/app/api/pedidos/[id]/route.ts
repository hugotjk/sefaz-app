import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { b2Delete } from "@/lib/b2";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const p = await prisma.pedido.findUnique({
    where: { id: params.id },
    include: { produtos: { orderBy: { ref: "asc" }, include: { qtds: { select: { loja: true, grupo: true, tamanhos: true, total: true } } } } },
  });
  if (!p) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  return NextResponse.json({
    pedido: { id: p.id, fornecedor: p.fornecedor, nome: p.nome, colecao: p.colecao, dataPedido: p.dataPedido, totalPecas: p.totalPecas, totalValor: Number(p.totalValor), grupos: p.grupos, arquivoNome: p.arquivoNome },
    produtos: p.produtos.map((x) => ({ id: x.id, ref: x.ref, descricao: x.descricao, cor: x.cor, grupoProduto: x.grupoProduto, custo: x.custo == null ? null : Number(x.custo), pdv: x.pdv == null ? null : Number(x.pdv), qtds: x.qtds })),
  });
}

export async function DELETE(_: Request, { params }: { params: { id: string } }) {
  const p = await prisma.pedido.findUnique({ where: { id: params.id }, select: { arquivoChave: true } });
  if (!p) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  await prisma.pedido.delete({ where: { id: params.id } });
  if (p.arquivoChave) await b2Delete(p.arquivoChave).catch(() => {});
  return NextResponse.json({ ok: true });
}
