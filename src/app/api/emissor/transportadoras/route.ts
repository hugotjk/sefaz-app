import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Transportadoras já usadas nas devoluções (para preencher o transporte numa nova emissão). */
export async function GET() {
  const transportadoras = await prisma.emissorTransportadora.findMany({ orderBy: { nome: "asc" } });
  return NextResponse.json({ transportadoras });
}
