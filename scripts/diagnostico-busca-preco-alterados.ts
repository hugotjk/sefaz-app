/**
 * Diagnóstico SOMENTE LEITURA: a busca de preço por variação (a mesma da rotina
 * pdv-sync-alterados) encontra (a) variações que JÁ têm preço no banco (controle)
 * e (b) variações recentes que estão sem preço?
 *
 * Uso: npx tsx --env-file=.env scripts\diagnostico-busca-preco-alterados.ts
 */
import { PrismaClient } from "@prisma/client";
import { listarPrecos } from "../src/lib/pdvapi";
import { precosPorVariacao } from "../src/lib/preco-por-variacao";

const prisma = new PrismaClient();
const TABELA = 3; // "3 VAREJO"

async function main() {
  const { paginacao } = await listarPrecos(TABELA, { pagina: 1, tamanhoPagina: 50 });
  const totalPaginas = paginacao?.TotalPaginas ?? 0;
  console.log(`Tabela ${TABELA}: ${totalPaginas} páginas`);

  const controle = await prisma.$queryRawUnsafe<{ id: string; preco: string }[]>(`
    SELECT v.id, pv."preco"::text AS preco
    FROM "VariacaoProduto" v
    JOIN "Produto" p ON p.id = v."produtoId"
    JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id
    WHERE p."dataAtualizacaoPdv" >= NOW() - INTERVAL '7 days'
    ORDER BY p."dataAtualizacaoPdv" DESC
    LIMIT 8
  `);
  const semPreco = await prisma.$queryRawUnsafe<{ id: string }[]>(`
    SELECT v.id
    FROM "VariacaoProduto" v
    JOIN "Produto" p ON p.id = v."produtoId"
    LEFT JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id
    WHERE p."dataAtualizacaoPdv" >= NOW() - INTERVAL '7 days' AND pv."variacaoId" IS NULL
    ORDER BY p."dataAtualizacaoPdv" DESC
    LIMIT 8
  `);

  const ids = [...controle.map((c) => c.id), ...semPreco.map((s) => s.id)];
  const { precos, chamadas } = await precosPorVariacao(TABELA, ids, totalPaginas);
  console.log(`Chamadas à API de preços: ${chamadas}\n`);

  console.log("CONTROLE (já têm preço no banco):");
  for (const c of controle) {
    const a = precos.get(c.id);
    console.log(` ${c.id} | banco ${c.preco} | busca ${a ? a.preco : "NÃO ACHOU"}`);
  }
  console.log("\nSEM PREÇO NO BANCO:");
  for (const s of semPreco) {
    const a = precos.get(s.id);
    console.log(` ${s.id} | busca ${a ? `${a.preco} (promo ${a.promo})` : "NÃO ACHOU"}`);
  }
}

main().finally(() => prisma.$disconnect());
