import { prisma } from "@/lib/db";

/** Modelos para sugerir: os da regra de identificação das notas (DUBS, THUG NINE, ME LEVA FARM...), os do PDV e os de pedidos anteriores. */
export async function listarModelos(): Promise<string[]> {
  const [regra, antigos, pdv] = await Promise.all([
    prisma.$queryRawUnsafe<{ m: string }[]>(`SELECT DISTINCT "modeloIdentificado" AS m FROM "NotaItem" WHERE "modeloIdentificado" IS NOT NULL AND "modeloIdentificado" <> ''`),
    prisma.pedido.findMany({ distinct: ["modelo"], select: { modelo: true } }),
    prisma.produto.findMany({ distinct: ["modeloNome"], where: { modeloNome: { not: null } }, select: { modeloNome: true } }),
  ]);
  const vistos = new Map<string, string>(); // sem diferenciar maiúsculas; a regra tem prioridade
  for (const m of [...regra.map((r) => r.m), ...antigos.map((a) => a.modelo), ...pdv.map((p) => p.modeloNome as string)]) {
    const k = m.trim().toUpperCase(); if (k && !vistos.has(k)) vistos.set(k, m.trim());
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
