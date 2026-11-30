/**
 * Somente leitura: lista os produtos que as notas esperam (EAN de nota sem variação cadastrada)
 * mas que continuam SEM NENHUMA variação no catálogo (no PDV também não têm grade).
 * Uso: npx tsx --env-file=.env scripts/listar-produtos-sem-variacao.ts --rede=2
 * Gera produtos-sem-variacao.csv na pasta atual.
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { writeFileSync } from "fs";
const prisma = new PrismaClient();
const a = process.argv.find((x) => x.startsWith("--rede="));
const REDE = a ? Number(a.split("=")[1]) : null;

async function main() {
  const rows = await prisma.$queryRaw<any[]>(Prisma.sql`
    WITH chaves AS (
      SELECT upper(trim(i."modeloIdentificado")) AS mod_u, upper(trim(i."referenciaFornecedorIdentificada")) AS ref_u,
             count(*) AS itens, min(i.ean) AS ean_exemplo, max(i."descricao") AS descricao
        FROM "NotaItem" i
       WHERE i.ean ~ '^[0-9]{8,14}$'
         AND COALESCE(i."modeloIdentificado",'') <> '' AND COALESCE(i."referenciaFornecedorIdentificada",'') <> ''
         AND NOT EXISTS (SELECT 1 FROM "VariacaoProduto" v WHERE v.ean = i.ean)
       GROUP BY 1, 2)
    SELECT p.id, p."redeId", p.nome, p."modeloNome", p."referenciaFornecedor", p."fornecedorNome",
           c.itens, c.ean_exemplo, c.descricao
      FROM chaves c
      JOIN "Produto" p ON upper(trim(p."referenciaFornecedor")) = c.ref_u AND upper(trim(p."modeloNome")) = c.mod_u
     WHERE NOT EXISTS (SELECT 1 FROM "VariacaoProduto" v WHERE v."produtoId" = p.id)
       ${REDE != null ? Prisma.sql`AND p."redeId" = ${REDE}` : Prisma.empty}
     ORDER BY p."fornecedorNome", p."modeloNome", p."referenciaFornecedor"`);
  console.log(`${rows.length} produtos sem nenhuma variação:\n`);
  for (const r of rows) console.log(`${r.id} | ${r.modeloNome} | ref ${r.referenciaFornecedor} | ${r.fornecedorNome ?? "-"} | ${r.nome ?? "-"} | ${r.itens} item(ns) de nota`);
  const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const cab = ["id", "rede", "nome", "modelo", "referenciaFornecedor", "fornecedor", "itensNota", "eanExemplo", "descricaoNota"];
  writeFileSync("produtos-sem-variacao.csv", "\uFEFF" + [cab.join(";"), ...rows.map((r) => [r.id, r.redeId, r.nome, r.modeloNome, r.referenciaFornecedor, r.fornecedorNome, r.itens, r.ean_exemplo, r.descricao].map(esc).join(";"))].join("\n"));
  console.log("\nArquivo: produtos-sem-variacao.csv");
}
main().finally(() => prisma.$disconnect());
