import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { b2Delete } from "@/lib/b2";
import { resolverPedidoId } from "@/lib/pedido-slug";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const pid = await resolverPedidoId(params.id);
  const p = pid && await prisma.pedido.findUnique({
    where: { id: pid },
    include: { produtos: { orderBy: { ref: "asc" }, include: { qtds: { select: { loja: true, grupo: true, tamanhos: true, total: true } } } } },
  });
  if (!p) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  return NextResponse.json({
    pedido: { id: p.id, slug: p.slug, modelo: p.modelo, nome: p.nome, colecao: p.colecao, dataPedido: p.dataPedido, totalPecas: p.totalPecas, totalValor: Number(p.totalValor), grupos: p.grupos, arquivoNome: p.arquivoNome },
    produtos: p.produtos.map((x) => ({ id: x.id, ref: x.ref, descricao: x.descricao, cor: x.cor, grupoProduto: x.grupoProduto, custo: x.custo == null ? null : Number(x.custo), pdv: x.pdv == null ? null : Number(x.pdv), qtds: x.qtds })),
  });
}

export async function DELETE(_: Request, { params }: { params: { id: string } }) {
  const pid = await resolverPedidoId(params.id);
  const p = pid && await prisma.pedido.findUnique({ where: { id: pid }, select: { arquivoChave: true } });
  if (!pid || !p) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  await prisma.pedido.delete({ where: { id: pid } });
  if (p.arquivoChave) await b2Delete(p.arquivoChave).catch(() => {});
  return NextResponse.json({ ok: true });
}

/** Edita os dados do cabeçalho: { nome?, modelo?, colecao?, data? } */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof b.nome === "string" && b.nome.trim()) data.nome = b.nome.trim();
  if (typeof b.modelo === "string" && b.modelo.trim()) data.modelo = b.modelo.trim();
  if (typeof b.colecao === "string") data.colecao = b.colecao.trim() || null;
  if (typeof b.data === "string" && b.data) data.dataPedido = new Date(b.data);
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nada para alterar." }, { status: 400 });
  const pid = await resolverPedidoId(params.id);
  if (!pid) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  await prisma.pedido.update({ where: { id: pid }, data });
  return NextResponse.json({ ok: true });
}
