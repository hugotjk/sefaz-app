import { NextResponse } from "next/server";
import { inngest } from "@/lib/inngest";
import { contarItensReprocessar, gravarStatusReprocessar, lerStatusReprocessar } from "@/lib/reprocessar-itens";

export const dynamic = "force-dynamic";

// Considera "travado" um status "rodando" sem atualização há mais de 15 min (deixa reiniciar).
const TRAVADO_MS = 15 * 60 * 1000;

export async function GET() {
  const status = await lerStatusReprocessar();
  const total = await contarItensReprocessar("todos");
  return NextResponse.json({ status, total });
}

export async function POST() {
  const atual = await lerStatusReprocessar();
  if (atual?.estado === "rodando" && Date.now() - new Date(atual.atualizadoEm).getTime() < TRAVADO_MS) {
    return NextResponse.json({ jaRodando: true, status: atual });
  }
  const agora = new Date().toISOString();
  const total = await contarItensReprocessar("todos");
  const status = {
    estado: "rodando" as const,
    escopo: "todos" as const,
    total,
    vistos: 0,
    atualizados: 0,
    viraramCadastro: 0,
    perderiam: 0,
    iniciadoEm: agora,
    atualizadoEm: agora,
  };
  await gravarStatusReprocessar(status);
  await inngest.send({ name: "itens/reprocessar", data: { escopo: "todos" } });
  return NextResponse.json({ iniciado: true, status });
}
