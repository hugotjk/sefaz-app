import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Lojas que já têm quantidade neste pedido (para perguntar substituir/somar na reimportação). */
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const r = await prisma.$queryRawUnsafe<{ loja: string; grupo: string | null; pecas: bigint }[]>(
    `SELECT q.loja, MAX(q.grupo) AS grupo, SUM(q.total)::bigint AS pecas FROM "PedidoQtd" q JOIN "PedidoProduto" p ON p.id = q."pedidoProdutoId"
      WHERE p."pedidoId" = $1 GROUP BY q.loja ORDER BY q.loja`, params.id);
  return NextResponse.json({ lojas: r.map((x) => ({ loja: x.loja, grupo: x.grupo, pecas: Number(x.pecas) })) });
}
