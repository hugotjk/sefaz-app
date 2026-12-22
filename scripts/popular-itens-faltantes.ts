/**
 * Notas que têm XML completo mas NENHUM item (NotaItem) — ficaram assim quando o XML foi salvo ao
 * abrir/baixar o DANFE antes do job `completarXmlNotas`. Popula os itens delas (como o job faz).
 *
 *   Simulação (só conta e lista): npx tsx --env-file=.env scripts/popular-itens-faltantes.ts
 *   Gravar:                       npx tsx --env-file=.env scripts/popular-itens-faltantes.ts --apply
 *   Opção: --limite=N (processa no máximo N notas)
 */
import { PrismaClient } from "@prisma/client";
import { popularNotaItens } from "../src/lib/popular-nota-itens";
import { ehResumoNFe } from "../src/lib/parse-nfe-xml";

const prisma = new PrismaClient();
const APLICAR = process.argv.includes("--apply");
const LIMITE = Number(process.argv.find((a) => a.startsWith("--limite="))?.split("=")[1] ?? 0) || 0;

async function main() {
  const ids = await prisma.$queryRaw<{ id: string; emitente: string | null; numero: string | null; dataEmissao: Date | null }[]>`
    SELECT n.id, n."emitenteNome" AS emitente, n.numero, n."dataEmissao"
    FROM "Note" n
    WHERE n."xmlCompleto" <> ''
      AND NOT EXISTS (SELECT 1 FROM "NotaItem" i WHERE i."noteId" = n.id)
    ORDER BY n."dataEmissao" DESC NULLS LAST`;
  const alvo = LIMITE ? ids.slice(0, LIMITE) : ids;
  console.log(`${APLICAR ? "[APPLY]" : "[SIMULAÇÃO]"} notas com XML e sem itens: ${ids.length}${LIMITE ? ` (processando ${alvo.length})` : ""}`);

  const porEmitente = new Map<string, number>();
  for (const n of ids) porEmitente.set(n.emitente ?? "(sem emitente)", (porEmitente.get(n.emitente ?? "(sem emitente)") ?? 0) + 1);
  [...porEmitente.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([e, q]) => console.log(`  ${q}\t${e}`));
  if (!APLICAR) { console.log("\nNada foi gravado. Rode com --apply para popular os itens."); return; }

  let ok = 0, resumo = 0, vazias = 0, erros = 0, itens = 0;
  for (let i = 0; i < alvo.length; i++) {
    const n = await prisma.note.findUnique({ where: { id: alvo[i].id }, select: { id: true, xmlCompleto: true } });
    if (!n) continue;
    if (ehResumoNFe(n.xmlCompleto)) { resumo++; continue; }
    try {
      const r = await popularNotaItens(n.id, n.xmlCompleto);
      if (r.itens === 0) vazias++; else { ok++; itens += r.itens; }
    } catch (e: any) { erros++; console.error("  erro", alvo[i].id, e?.message ?? e); }
    if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${alvo.length} | ok ${ok} | itens ${itens} | erros ${erros}`);
  }
  console.log(`\n=== RESUMO === notas populadas: ${ok} | itens criados: ${itens} | só resumo (ignoradas): ${resumo} | sem itens no XML: ${vazias} | erros: ${erros}`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
