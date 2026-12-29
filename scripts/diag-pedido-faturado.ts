/**
 * Testa se dá para ligar um pedido às notas faturadas (por referência), sem gravar nada.
 *   npx tsx --env-file=.env scripts/diag-pedido-faturado.ts            (lista os pedidos)
 *   npx tsx --env-file=.env scripts/diag-pedido-faturado.ts <id-do-pedido>
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const norm = (s: string | null | undefined) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function main() {
  const id = process.argv[2];
  if (!id) {
    const ps = await prisma.pedido.findMany({ select: { id: true, modelo: true, nome: true, dataPedido: true, totalPecas: true }, orderBy: { createdAt: "desc" } });
    for (const p of ps) console.log(`${p.id}  ${p.nome}  (${p.modelo})  ${p.totalPecas} peças  entrega ${p.dataPedido?.toISOString().slice(0, 10) ?? "—"}`);
    return;
  }
  const ped = await prisma.pedido.findUniqueOrThrow({ where: { id }, include: { produtos: { select: { ref: true, qtds: { select: { total: true } } } } } });
  const refs = new Map<string, string>(); // normalizada -> original
  for (const p of ped.produtos) if (p.qtds.some((q) => q.total > 0)) refs.set(norm(p.ref), p.ref);
  console.log(`Pedido: ${ped.nome} | modelo ${ped.modelo} | ${refs.size} referências compradas | entrega a partir de ${ped.dataPedido?.toISOString().slice(0, 10) ?? "—"}`);

  const desde = ped.dataPedido ?? new Date("2000-01-01");
  const itens = await prisma.notaItem.findMany({
    where: { modeloIdentificado: { contains: ped.modelo.split(" ")[0], mode: "insensitive" }, note: { dataEmissao: { gte: desde } } },
    select: { codigoProduto: true, descricao: true, referenciaFornecedorIdentificada: true, quantidade: true, note: { select: { cnpjDestino: true, dataEmissao: true, numero: true, emitenteNome: true } } },
    take: 20000,
  });
  console.log(`Itens de notas com modelo parecido (a partir da data): ${itens.length}`);
  let casou = 0; const casadas = new Set<string>(); const sobras = new Map<string, number>();
  for (const it of itens) {
    const cands = [norm(it.referenciaFornecedorIdentificada), norm(it.codigoProduto)];
    const hit = [...refs.keys()].find((r) => cands.some((c) => c && (c === r || c.startsWith(r) || r.startsWith(c))));
    if (hit) { casou++; casadas.add(hit); } else { const k = `${it.codigoProduto} | ${it.referenciaFornecedorIdentificada ?? "-"} | ${it.descricao.slice(0, 40)}`; sobras.set(k, (sobras.get(k) ?? 0) + 1); }
  }
  console.log(`Itens que casaram com o pedido: ${casou} | referências do pedido com faturamento: ${casadas.size}/${refs.size}`);
  console.log("Exemplos de itens SEM casar (código da nota | ref identificada | descrição):");
  [...sobras.entries()].slice(0, 12).forEach(([k, n]) => console.log(`  ${n}x ${k}`));
  console.log("Exemplos de referências do pedido:", [...refs.values()].slice(0, 6).join(", "));
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
