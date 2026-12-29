import { prisma } from "@/lib/db";
import { b2Put } from "@/lib/b2";
import type { ProdutoAdidas } from "@/lib/pedido-adidas";

export type Modo = "novo" | "substituir" | "somar";

/** Recalcula totais e a lista de lojas por grupo do pedido a partir das quantidades gravadas. */
export async function recalcularPedido(pedidoId: string) {
  const [t] = await prisma.$queryRawUnsafe<{ pecas: bigint | null; valor: string | null }[]>(
    `SELECT SUM(q.total)::bigint AS pecas, SUM(q.total * COALESCE(p.custo, 0))::text AS valor
       FROM "PedidoQtd" q JOIN "PedidoProduto" p ON p.id = q."pedidoProdutoId" WHERE p."pedidoId" = $1`, pedidoId);
  const lg = await prisma.$queryRawUnsafe<{ loja: string; grupo: string | null }[]>(
    `SELECT DISTINCT q.loja, q.grupo FROM "PedidoQtd" q JOIN "PedidoProduto" p ON p.id = q."pedidoProdutoId" WHERE p."pedidoId" = $1`, pedidoId);
  const final: Record<string, string[]> = {};
  for (const x of lg) (final[x.grupo ?? "—"] ??= []).push(x.loja);
  const atual = await prisma.pedido.findUnique({ where: { id: pedidoId }, select: { grupos: true } });
  const sugerido = (atual?.grupos as any)?.sugerido ?? {};
  await prisma.pedido.update({
    where: { id: pedidoId },
    data: { totalPecas: Number(t?.pecas ?? 0), totalValor: Math.round(Number(t?.valor ?? 0) * 100) / 100, grupos: { final, sugerido } },
  });
}

/** Grava os produtos/quantidades de UMA loja (um arquivo) num pedido. */
export async function gravarLoja(p: {
  pedidoId: string; loja: string; grupo: string | null; modo: Modo; produtos: ProdutoAdidas[];
}) {
  const existentes = await prisma.pedidoProduto.findMany({ where: { pedidoId: p.pedidoId }, select: { id: true, ref: true, extras: true, descricao: true, custo: true, pdv: true } });
  const porRef = new Map(existentes.map((e) => [e.ref, e]));

  // quantidades atuais desta loja (para somar ou substituir)
  const atuais = await prisma.pedidoQtd.findMany({ where: { loja: p.loja, produto: { pedidoId: p.pedidoId } }, select: { id: true, pedidoProdutoId: true, tamanhos: true } });
  if (p.modo === "substituir" && atuais.length) await prisma.pedidoQtd.deleteMany({ where: { id: { in: atuais.map((a) => a.id) } } });
  const atualPorProd = new Map(atuais.map((a) => [a.pedidoProdutoId, a]));

  // produtos novos
  const novos = p.produtos.filter((x) => !porRef.has(x.ref));
  const idsNovos = novos.map(() => crypto.randomUUID());
  if (novos.length) {
    await prisma.pedidoProduto.createMany({
      data: novos.map((x, i) => ({ id: idsNovos[i], pedidoId: p.pedidoId, ref: x.ref, descricao: x.descricao, cor: x.cor, grupoProduto: x.grupoProduto, custo: x.custo, pdv: x.pdv, extras: x.extras as any })),
    });
    novos.forEach((x, i) => porRef.set(x.ref, { id: idsNovos[i], ref: x.ref, extras: x.extras as any, descricao: x.descricao, custo: null, pdv: null } as any));
  }
  // EANs de tamanhos novos entram nos extras do produto existente
  for (const x of p.produtos) {
    const e = porRef.get(x.ref)!; if (idsNovos.includes(e.id)) continue;
    const ex = (e.extras as any) ?? {}; const eans = { ...(ex.eans ?? {}) }; let mudou = false;
    for (const [t, ean] of Object.entries(x.extras.eans)) if (!eans[t]) { eans[t] = ean; mudou = true; }
    if (mudou) await prisma.pedidoProduto.update({ where: { id: e.id }, data: { extras: { ...ex, eans } } });
  }

  const criar: { pedidoProdutoId: string; loja: string; grupo: string | null; tamanhos: any; total: number }[] = [];
  for (const x of p.produtos) {
    const id = porRef.get(x.ref)!.id;
    let tam = { ...x.tamanhos };
    const atual = p.modo === "somar" ? atualPorProd.get(id) : undefined;
    if (atual) {
      const soma: Record<string, number> = { ...(atual.tamanhos as any) };
      for (const [k, v] of Object.entries(tam)) soma[k] = (soma[k] ?? 0) + v;
      tam = soma;
      await prisma.pedidoQtd.delete({ where: { id: atual.id } });
    }
    const total = Object.values(tam).reduce((a, b) => a + b, 0);
    if (total > 0) criar.push({ pedidoProdutoId: id, loja: p.loja, grupo: p.grupo, tamanhos: tam, total });
  }
  for (let i = 0; i < criar.length; i += 2000) await prisma.pedidoQtd.createMany({ data: criar.slice(i, i + 2000) });
  // no modo somar, quantidades de produtos que não vieram no arquivo continuam; o grupo é atualizado
  if (p.grupo) await prisma.pedidoQtd.updateMany({ where: { loja: p.loja, produto: { pedidoId: p.pedidoId } }, data: { grupo: p.grupo } });
  await recalcularPedido(p.pedidoId);
  return { produtos: p.produtos.length, pecas: criar.reduce((a, c) => a + c.total, 0) };
}

export async function guardarOriginal(pedidoId: string, loja: string, buf: Buffer) {
  const chave = `pedidos/${pedidoId}/${loja.replace(/[^A-Za-z0-9]+/g, "_")}-${Date.now()}.xlsx`;
  await b2Put(chave, buf, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  await prisma.pedido.update({ where: { id: pedidoId }, data: { arquivoChave: chave } });
}
