/**
 * Preenche EAN / cor / tamanho das variações do app a partir da base compacta do PC
 * (Desktop\Banco de Dados\_ferramenta\base_variacoes.csv, gerado por exportar_variacoes_base.py).
 * Casa pelo id da variação (= código de barras). Só PREENCHE o que está vazio: nunca troca EAN,
 * cor ou tamanho que o app já tem. Seguro para repetir.
 *
 *   Simulação (não grava): npx tsx --env-file=.env scripts/importar-variacoes-base.ts "C:\Users\Hugo\Desktop\Banco de Dados\_ferramenta\base_variacoes.csv"
 *   Gravar:                npx tsx --env-file=.env scripts/importar-variacoes-base.ts "C:\...\base_variacoes.csv" --apply
 */
import { PrismaClient, Prisma } from "@prisma/client";
import fs from "node:fs";
import readline from "node:readline";

const prisma = new PrismaClient();
const APLICAR = process.argv.includes("--apply");
const caminho = process.argv.slice(2).find((a) => !a.startsWith("--"));
const LOTE = 2000;

async function lerCsv(path: string) {
  const rl = readline.createInterface({ input: fs.createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  const linhas: { id: string; ean: string; cor: string; tam: string }[] = [];
  let primeira = true;
  for await (const bruta of rl) {
    const l = primeira ? bruta.replace(/^\uFEFF/, "") : bruta;
    if (primeira) { primeira = false; continue; } // cabeçalho
    const [id, ean, cor, tam] = l.split(";");
    if (id?.trim()) linhas.push({ id: id.trim(), ean: (ean ?? "").trim(), cor: (cor ?? "").trim(), tam: (tam ?? "").trim() });
  }
  return linhas;
}

async function main() {
  if (!caminho) throw new Error("Informe o caminho do base_variacoes.csv");
  const linhas = await lerCsv(caminho);
  console.log(`${APLICAR ? "[APPLY]" : "[SIMULAÇÃO]"} ${linhas.length} variações no arquivo`);

  let achadas = 0, ganhouEan = 0, ganhouTam = 0, ganhouCor = 0, eanIgnoradoJaExiste = 0;
  for (let i = 0; i < linhas.length; i += LOTE) {
    const lote = linhas.slice(i, i + LOTE);
    const ids = lote.map((x) => x.id);
    const existentes = await prisma.variacaoProduto.findMany({ where: { id: { in: ids } }, select: { id: true, ean: true, cor: true, tamanho: true } });
    const porId = new Map(existentes.map((e) => [e.id, e]));
    const alvo = lote.filter((x) => {
      const e = porId.get(x.id);
      if (!e) return false;
      achadas++;
      const gEan = !e.ean && !!x.ean, gTam = !e.tamanho && !!x.tam, gCor = !e.cor && !!x.cor;
      if (gEan) ganhouEan++; if (gTam) ganhouTam++; if (gCor) ganhouCor++;
      return gEan || gTam || gCor;
    });
    if (APLICAR && alvo.length) {
      await prisma.$executeRaw(Prisma.sql`
        UPDATE "VariacaoProduto" v SET
          ean = CASE WHEN (v.ean IS NULL OR v.ean = '') AND t.ean <> '' THEN t.ean ELSE v.ean END,
          cor = CASE WHEN (v.cor IS NULL OR v.cor = '') AND t.cor <> '' THEN t.cor ELSE v.cor END,
          tamanho = CASE WHEN (v.tamanho IS NULL OR v.tamanho = '') AND t.tam <> '' THEN t.tam ELSE v.tamanho END,
          "updatedAt" = now()
        FROM (SELECT unnest(${alvo.map((x) => x.id)}::text[]) AS id, unnest(${alvo.map((x) => x.ean)}::text[]) AS ean,
                     unnest(${alvo.map((x) => x.cor)}::text[]) AS cor, unnest(${alvo.map((x) => x.tam)}::text[]) AS tam) t
        WHERE v.id = t.id`);
    }
    if ((i / LOTE) % 20 === 0) console.log(`  ${Math.min(i + LOTE, linhas.length)}/${linhas.length}...`);
  }
  void eanIgnoradoJaExiste;
  console.log(`\nVariações do arquivo que existem no app: ${achadas} (não existem no app: ${linhas.length - achadas})`);
  console.log(`${APLICAR ? "Preenchidas" : "Seriam preenchidas"}: EAN ${ganhouEan} | tamanho ${ganhouTam} | cor ${ganhouCor}`);
  if (!APLICAR) console.log("Nada foi gravado. Rode com --apply para gravar.");
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
