/**
 * Diagnóstico SOMENTE LEITURA (só banco do app, não chama o PDV): todas as variações
 * (tamanhos) de um mesmo produto têm o mesmo preço no banco?
 *
 * Uso: npx tsx --env-file=.env scripts\diagnostico-preco-igual-por-produto.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const [r] = await prisma.$queryRawUnsafe<{ produtos: bigint; iguais: bigint; diferentes: bigint }[]>(`
    WITH g AS (
      SELECT v."produtoId",
             COUNT(*) AS n,
             COUNT(DISTINCT (pv."preco", pv."precoPromocional")) AS distintos
      FROM "VariacaoProduto" v
      JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id
      GROUP BY v."produtoId"
      HAVING COUNT(*) > 1
    )
    SELECT COUNT(*) AS produtos,
           COUNT(*) FILTER (WHERE distintos = 1) AS iguais,
           COUNT(*) FILTER (WHERE distintos > 1) AS diferentes
    FROM g
  `);
  console.log(`Produtos com 2+ variações precificadas: ${r.produtos} | preço igual em todas: ${r.iguais} | preços diferentes entre tamanhos: ${r.diferentes}`);

  const amostra = await prisma.$queryRawUnsafe<{ produtoId: string; menor: string; maior: string; n: bigint }[]>(`
    SELECT v."produtoId", MIN(pv."preco")::text AS menor, MAX(pv."preco")::text AS maior, COUNT(*) AS n
    FROM "VariacaoProduto" v
    JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id
    GROUP BY v."produtoId"
    HAVING COUNT(*) > 1 AND COUNT(DISTINCT (pv."preco", pv."precoPromocional")) > 1
    ORDER BY COUNT(*) DESC
    LIMIT 10
  `);
  if (amostra.length) {
    console.log("Exemplos com preços diferentes entre tamanhos:");
    for (const a of amostra) console.log(` produto ${a.produtoId} | ${a.n} variações | menor ${a.menor} | maior ${a.maior}`);
  }
}

main().finally(() => prisma.$disconnect());
