import { prisma } from "@/lib/db";

/** "Dubs Verão 27" → "dubs-verao-27" */
export function slugDe(nome: string): string {
  const s = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || "pedido";
}

/** Slug livre: se já existe, acrescenta -2, -3... */
export async function slugUnico(nome: string): Promise<string> {
  const base = slugDe(nome);
  let s = base, n = 1;
  while (await prisma.pedido.findUnique({ where: { slug: s }, select: { id: true } })) s = `${base}-${++n}`;
  return s;
}

/** Aceita o id ou o slug e devolve o id. */
export async function resolverPedidoId(idOuSlug: string): Promise<string | null> {
  const p = await prisma.pedido.findFirst({ where: { OR: [{ id: idOuSlug }, { slug: idOuSlug }] }, select: { id: true } });
  return p?.id ?? null;
}
