/**
 * Somente leitura: mostra como o app tratou itens de nota por código (prefixo) ou EAN.
 * Uso: npx tsx --env-file=.env scripts\diag-item-nota.ts --codigo=0H7MBO035  | --ean=7901122167387 | --ref=1900023600-33
 */
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];

async function main() {
  const codigo = arg("codigo"), ean = arg("ean"), ref = arg("ref");
  if (!codigo && !ean && !ref) { console.log("Use --codigo=PREFIXO, --ean=NUMERO ou --ref=REFERENCIA"); return; }
  const itens = await prisma.notaItem.findMany({
    where: ref ? { referenciaFornecedorIdentificada: { contains: ref, mode: "insensitive" } } : codigo ? { codigoProduto: { startsWith: codigo } } : { ean },
    include: { note: true },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  console.log(`${itens.length} item(ns) de nota encontrados\n`);
  for (const it of itens) {
    const n: any = it.note;
    console.log(`NF ${n.numero ?? "?"} | emitente: ${n.emitenteNome ?? "?"} (${n.emitenteCnpj ?? "?"})`);
    console.log(`  cProd ${it.codigoProduto} | ${it.descricao} | EAN ${it.ean}`);
    console.log(`  modelo identificado: ${it.modeloIdentificado ?? "(nenhum)"} | ref fornecedor: ${it.referenciaFornecedorIdentificada ?? "(nenhuma)"} | regra específica: ${it.referenciaComRegraEspecifica} | temCadastro: ${it.temCadastro}`);
    if (it.ean) {
      const v = await prisma.variacaoProduto.findFirst({ where: { ean: it.ean }, select: { id: true, produtoId: true } });
      console.log(`  variação no catálogo com esse EAN: ${v ? `${v.id} (produto ${v.produtoId})` : "NÃO"}`);
    }
    if (it.referenciaFornecedorIdentificada) {
      const p = await prisma.produto.findMany({ where: { referenciaFornecedor: { equals: it.referenciaFornecedorIdentificada, mode: "insensitive" } }, select: { id: true, nome: true, modeloNome: true }, take: 3 });
      console.log(`  produtos com essa referência: ${p.length ? p.map((x) => `${x.id} ${x.modeloNome}`).join(" | ") : "NENHUM"}`);
    }
    console.log("");
  }
}
main().finally(() => prisma.$disconnect());
