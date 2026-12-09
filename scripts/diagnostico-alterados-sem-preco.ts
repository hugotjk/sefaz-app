/**
 * Diagnóstico SOMENTE LEITURA: das variações dos produtos alterados nos últimos 7 dias,
 * quantas têm preço no banco do app (PrecoVariacao)?
 *
 * Uso: npx tsx --env-file=.env scripts\diagnostico-alterados-sem-preco.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const [r] = await prisma.$queryRawUnsafe<{ variacoes: bigint; com_preco: bigint; sem_preco: bigint }[]>(`
    SELECT COUNT(*) AS variacoes,
           COUNT(pv."variacaoId") AS com_preco,
           COUNT(*) - COUNT(pv."variacaoId") AS sem_preco
    FROM "VariacaoProduto" v
    JOIN "Produto" p ON p.id = v."produtoId"
    LEFT JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id
    WHERE p."variacoesDataPdv" IS NOT NULL
      AND p."dataAtualizacaoPdv" >= NOW() - INTERVAL '7 days'
  `);
  console.log(`Variações: ${r.variacoes} | com preço: ${r.com_preco} | sem preço: ${r.sem_preco}`);

  const amostra = await prisma.$queryRawUnsafe<{ id: string; produtoId: string; atualizado: Date }[]>(`
    SELECT v.id, v."produtoId", p."dataAtualizacaoPdv" AS atualizado
    FROM "VariacaoProduto" v
    JOIN "Produto" p ON p.id = v."produtoId"
    LEFT JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id
    WHERE p."variacoesDataPdv" IS NOT NULL
      AND p."dataAtualizacaoPdv" >= NOW() - INTERVAL '7 days'
      AND pv."variacaoId" IS NULL
    ORDER BY p."dataAtualizacaoPdv" DESC
    LIMIT 10
  `);
  console.log("Amostra de variações sem preço (me mande estes ids):");
  for (const a of amostra) console.log(` variacao ${a.id} | produto ${a.produtoId} | alterado ${a.atualizado.toISOString()}`);
}

main().finally(() => prisma.$disconnect());
