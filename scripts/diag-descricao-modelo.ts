/**
 * Diagnóstico SOMENTE LEITURA: compara a descrição que o nosso padrão geraria (a partir das notas) com o
 * nome que está no PDV, referência por referência. Hoje o padrão automático existe para ME LEVA FARM:
 * descrição da nota (sem tamanho) + código do produto na nota.
 *
 *   npx tsx --env-file=.env scripts/diag-descricao-modelo.ts --modelo="ME LEVA FARM"
 *   Opções: --refs=78342655M,78340655R  (só essas referências)  --rede=2  --limite=40 (linhas na tela)
 *
 * Grava divergencias-descricao.csv (separador ;) na pasta atual com todas as diferenças.
 */
import { writeFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
import { tamanhoEDescricaoDoItem } from "../src/lib/exportar-cadastro-produtos";

const prisma = new PrismaClient();
const arg = (n: string) => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3);
const MODELO = (arg("modelo") ?? "").trim().toUpperCase();
const REDE = Number(arg("rede") ?? 2);
const LIMITE = Number(arg("limite") ?? 40);
const REFS = (arg("refs") ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
const limpar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

async function main() {
  if (!MODELO) throw new Error('use --modelo="ME LEVA FARM"');
  if (MODELO !== "ME LEVA FARM") console.log(`Aviso: só o ME LEVA FARM tem padrão de descrição pela nota; para ${MODELO} só mostro a nota e o PDV.`);

  const itens = await prisma.$queryRaw<any[]>`
    SELECT DISTINCT ON (upper(trim(i."referenciaFornecedorIdentificada")))
           upper(trim(i."referenciaFornecedorIdentificada")) AS ref, i."modeloIdentificado" AS modelo,
           regexp_replace(i."codigoProduto", '[^[:print:]]', ' ', 'g') AS codigo,
           regexp_replace(i."descricao", '[^[:print:]]', ' ', 'g') AS descricao,
           regexp_replace(COALESCE(n."emitenteNome", ''), '[^[:print:]]', ' ', 'g') AS emitente,
           n.numero AS nota, n."dataEmissao" AS data, i.ean, i."infAdProd" AS inf
      FROM "NotaItem" i JOIN "Note" n ON n.id = i."noteId"
     WHERE i."modeloIdentificado" ILIKE ${MODELO} AND i."referenciaFornecedorIdentificada" IS NOT NULL
     ORDER BY upper(trim(i."referenciaFornecedorIdentificada")), n."dataEmissao" DESC NULLS LAST`;
  const alvo = REFS.length ? itens.filter((i) => REFS.includes(i.ref)) : itens;
  console.log(`Referências com nota (${MODELO}): ${itens.length}${REFS.length ? ` | pedidas: ${REFS.length}, achadas: ${alvo.length}` : ""}`);
  if (REFS.length) for (const r of REFS) if (!alvo.some((i) => i.ref === r)) console.log(`  ! ${r}: não achei nota com essa referência (modelo ${MODELO})`);

  const prods = await prisma.produto.findMany({
    where: { redeId: REDE, referenciaFornecedor: { in: alvo.map((i) => i.ref), mode: "insensitive" } },
    select: { id: true, nome: true, modeloNome: true, referenciaFornecedor: true },
  });
  const porRef = new Map<string, typeof prods>();
  for (const p of prods) {
    const k = (p.referenciaFornecedor ?? "").trim().toUpperCase();
    porRef.set(k, [...(porRef.get(k) ?? []), p]);
  }

  const linhas: string[][] = [["Referencia", "Codigo na nota", "Descricao na nota", "Descricao esperada (padrao)", "Nome no PDV", "Produto PDV", "Nota", "Emitente", "Situacao"]];
  let iguais = 0, difer = 0, semPdv = 0;
  for (const it of alvo) {
    const t = tamanhoEDescricaoDoItem({ emitente: it.emitente, modelo: it.modelo, codigo: it.codigo, descricao: it.descricao, ean: it.ean, infAdProd: it.inf, referencia: it.ref });
    const esperada = MODELO === "ME LEVA FARM" ? limpar(`${t.descSemTam} ${String(it.codigo).trim()}`) : "";
    const ps = porRef.get(it.ref) ?? [];
    if (!ps.length) {
      semPdv++;
      linhas.push([it.ref, it.codigo, it.descricao, esperada, "", "", String(it.nota ?? ""), it.emitente, "SEM PRODUTO NO PDV"]);
      continue;
    }
    for (const p of ps) {
      const ok = esperada && limpar(p.nome ?? "") === esperada;
      if (ok) iguais++; else difer++;
      linhas.push([it.ref, it.codigo, it.descricao, esperada, p.nome ?? "", p.id.slice(p.id.indexOf(":") + 1), String(it.nota ?? ""), it.emitente, !esperada ? "sem padrao" : ok ? "igual" : "DIFERENTE"]);
    }
  }
  console.log(`\nIguais ao padrão: ${iguais} | DIFERENTES: ${difer} | sem produto no PDV: ${semPdv}`);
  const dif = linhas.slice(1).filter((l) => l[8] === "DIFERENTE");
  console.log(`\n=== Diferenças (até ${LIMITE}) ===`);
  for (const l of dif.slice(0, LIMITE)) console.log(`ref ${l[0]} (PDV ${l[5]})\n  NOTA     : ${l[2]}\n  ESPERADA : ${l[3]}\n  NO PDV   : ${l[4]}`);
  const csv = "﻿" + linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  writeFileSync("divergencias-descricao.csv", csv, "utf8");
  console.log(`\nGravei divergencias-descricao.csv (${linhas.length - 1} linhas) na pasta atual.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
