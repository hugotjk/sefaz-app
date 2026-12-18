/**
 * Diagnóstico: por que o tamanho não aparece na Devolução para uma referência/EAN.
 * Só lê o banco (não grava nada).
 * Uso: npx tsx --env-file=.env scripts/diag-ean-tamanho.ts JZ2805 4068816659788 4068816659740
 *  (referência do fornecedor e/ou EANs, separados por espaço)
 */
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const eans = args.filter((a) => /^\d{8,}$/.test(a));
  const refs = args.filter((a) => !/^\d{8,}$/.test(a));

  for (const ref of refs) {
    const prods = await prisma.produto.findMany({
      where: { OR: [{ referenciaFornecedor: { contains: ref, mode: "insensitive" } }, { nome: { contains: ref, mode: "insensitive" } }] },
      select: { id: true, nome: true, referenciaFornecedor: true, redeId: true },
      take: 20,
    });
    console.log(`\nReferência ${ref}: ${prods.length} produto(s) no banco`);
    for (const p of prods) {
      const v = await prisma.variacaoProduto.findMany({ where: { produtoId: p.id }, select: { ean: true, tamanho: true } });
      console.log(` - ${p.id} | ${p.nome} | rede ${p.redeId} | variações: ${v.length}, com EAN: ${v.filter((x) => x.ean).length}, com tamanho: ${v.filter((x) => x.tamanho?.trim()).length}`);
    }
  }

  for (const ean of eans) {
    const v = await prisma.variacaoProduto.findMany({ where: { ean }, select: { id: true, produtoId: true, tamanho: true, cor: true } });
    console.log(`\nEAN ${ean}: ${v.length} variação(ões)`);
    for (const x of v) console.log(` - ${x.id} | produto ${x.produtoId} | tamanho "${x.tamanho ?? ""}" | cor "${x.cor ?? ""}"`);
  }
}
main().finally(() => prisma.$disconnect());
