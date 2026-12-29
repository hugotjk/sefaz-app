import { NextResponse } from "next/server";
import { calcularFaturado } from "@/lib/pedido-faturado";
import { resolverPedidoId } from "@/lib/pedido-slug";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Pedido x faturado (notas) por produto/loja/tamanho, status de cadastro e aviso de nota antes da entrega. */
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const pid = await resolverPedidoId(params.id);
  if (!pid) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  try {
    const r = await calcularFaturado(pid);
    return r ? NextResponse.json(r) : NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  } catch (e: any) { return NextResponse.json({ error: `Não consegui calcular o faturado: ${e?.message ?? e}` }, { status: 500 }); }
}
