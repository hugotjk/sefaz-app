import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Lista de pedidos (cabeçalhos). ?status=FEITO | A_FAZER */
export async function GET(req: Request) {
  const status = new URL(req.url).searchParams.get("status") ?? "FEITO";
  const pedidos = await prisma.pedido.findMany({
    where: { status }, orderBy: [{ dataPedido: "desc" }, { createdAt: "desc" }], take: 500,
    select: { id: true, slug: true, modelo: true, nome: true, colecao: true, dataPedido: true, totalPecas: true, totalValor: true, arquivoNome: true, createdAt: true },
  });
  return NextResponse.json({ pedidos: pedidos.map((p) => ({ ...p, totalValor: Number(p.totalValor) })) });
}
