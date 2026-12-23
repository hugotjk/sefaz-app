import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { LISTA } from "@/lib/emissor-envio";

export const dynamic = "force-dynamic";

export async function GET() {
  const emissoes = await prisma.emissaoNfe.findMany({ orderBy: { createdAt: "desc" }, take: 500, select: LISTA });
  const refs = await prisma.emissorLoja.findMany({
    where: { cnpj: { in: Array.from(new Set(emissoes.map((e) => e.lojaCnpj))) } },
    select: { cnpj: true, razaoSocial: true },
  });
  const nome = new Map(refs.map((r) => [r.cnpj, r.razaoSocial]));
  // Fornecedor (emitente da nota original): extraído no banco para não trafegar os XMLs.
  const ids = emissoes.map((e) => e.id);
  const forn = ids.length
    ? await prisma.$queryRawUnsafe<{ id: string; fornecedor: string | null }[]>(
        `SELECT id, substring("xmlOriginal" from '<emit><CNPJ>[0-9]+</CNPJ><xNome>([^<]*)</xNome>') AS fornecedor
           FROM "EmissaoNfe" WHERE id = ANY($1::text[])`, ids)
    : [];
  const fornecedor = new Map(forn.map((f) => [f.id, f.fornecedor]));
  const nc = ids.length
    ? await prisma.$queryRawUnsafe<{ id: string; n: number }[]>(
        `SELECT id, jsonb_array_length("cartasCorrecao")::int AS n FROM "EmissaoNfe" WHERE id = ANY($1::text[]) AND "cartasCorrecao" IS NOT NULL`, ids)
    : [];
  const cartas = new Map(nc.map((c) => [c.id, c.n]));
  return NextResponse.json({
    emissoes: emissoes.map((e) => ({ ...e, loja: nome.get(e.lojaCnpj) ?? e.lojaCnpj, fornecedor: fornecedor.get(e.id) ?? null, cartas: cartas.get(e.id) ?? 0 })),
  });
}
