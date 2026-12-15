/**
 * SOMENTE LEITURA: por que uma referência sai em 2 linhas na planilha de cadastro?
 * Mostra, para cada referência, os itens (sem cadastro) com descrição, tamanho identificado e a
 * "descrição sem tamanho" — que é a chave de agrupamento (modelo + referência + descrição).
 * Uso: npx tsx --env-file=.env scripts\diagnostico-linhas-repetidas.ts 60759089C002U 60856250C005U 60915943C005U
 */
import { prisma } from "../src/lib/db";
import { tamanhoEDescricaoDoItem } from "../src/lib/exportar-cadastro-produtos";

async function main() {
  const refs = process.argv.slice(2);
  if (!refs.length) throw new Error("Informe as referências.");
  for (const ref of refs) {
    const itens = await prisma.notaItem.findMany({
      where: { referenciaFornecedorIdentificada: ref, temCadastro: false },
      include: { note: { select: { emitenteNome: true, numero: true, dataEmissao: true } } },
      orderBy: { createdAt: "desc" },
    });
    console.log(`\n=== ${ref}: ${itens.length} item(ns) sem cadastro`);
    for (const i of itens) {
      const r = tamanhoEDescricaoDoItem({
        emitente: i.note.emitenteNome ?? null, modelo: i.modeloIdentificado, codigo: i.codigoProduto,
        descricao: i.descricao, ean: i.ean, infAdProd: i.infAdProd, referencia: i.referenciaFornecedorIdentificada,
      });
      console.log(`  nota ${i.note.numero ?? "?"} | cProd="${i.codigoProduto}" | xProd="${i.descricao}"`);
      console.log(`     ean=${i.ean ?? "-"} | tamanho=${r.tam ?? "(nenhum)"} | chave="${r.descSemTam}" | infAd="${(i.infAdProd ?? "").slice(0, 60)}"`);
    }
  }
}
main().finally(() => prisma.$disconnect());
