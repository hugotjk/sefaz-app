/**
 * Tamanho do banco e das maiores tabelas (para saber quanto resta do plano gratuito).
 *   npx tsx --env-file=.env scripts/tamanho-banco.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const [{ total }] = await prisma.$queryRawUnsafe<{ total: string }[]>(`SELECT pg_size_pretty(pg_database_size(current_database())) AS total`);
  console.log(`Banco inteiro: ${total}\n`);
  const t = await prisma.$queryRawUnsafe<{ tabela: string; tamanho: string; linhas: bigint }[]>(
    `SELECT relname AS tabela, pg_size_pretty(pg_total_relation_size(c.oid)) AS tamanho, c.reltuples::bigint AS linhas
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 15`);
  console.log("Maiores tabelas:");
  for (const r of t) console.log(`  ${r.tabela.padEnd(28)} ${r.tamanho.padStart(10)}   ~${Number(r.linhas).toLocaleString("pt-BR")} linhas`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
