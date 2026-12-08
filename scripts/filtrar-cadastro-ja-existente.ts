/**
 * SOMENTE LEITURA no banco. Pega uma planilha de cadastro (ex.: CADASTRO_ADIDAS_SEM_CADASTRO_08_12_2026.xlsx)
 * e tira as linhas cujo ReferenciaFornecedor (coluna J) JÁ existe como Produto no banco (sincronizado do PDV),
 * em qualquer rede, ativo ou inativo. Mantém as fórmulas de Descrição (H) e Comprador (AA) renumeradas.
 * Gera <arquivo>_FILTRADO.xlsx na mesma pasta + lista no console do que saiu.
 *
 *   npx tsx --env-file=.env scripts/filtrar-cadastro-ja-existente.ts CADASTRO_ADIDAS_SEM_CADASTRO_08_12_2026.xlsx
 */
import ExcelJS from "exceljs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const norm = (s: unknown) => String(s ?? "").toUpperCase().replace(/\s+/g, "").trim();

async function main() {
  const arq = process.argv[2];
  if (!arq) throw new Error("Informe o arquivo .xlsx");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(arq);
  const ws = wb.worksheets[0];

  const refs = new Set<string>();
  ws.eachRow((row, n) => { if (n > 1) refs.add(norm(row.getCell(10).value)); });
  const lista = [...refs].filter(Boolean);
  const achados = await prisma.$queryRaw<{ ref: string; modelo: string | null; inativo: boolean; criado: Date }[]>`
    SELECT UPPER(REPLACE("referenciaFornecedor", ' ', '')) AS ref, "modeloNome" AS modelo, inativo, "primeiroSyncEm" AS criado
    FROM "Produto"
    WHERE UPPER(REPLACE("referenciaFornecedor", ' ', '')) = ANY(${lista})`;
  const jaTem = new Map<string, (typeof achados)[number]>();
  for (const a of achados) if (!jaTem.has(a.ref)) jaTem.set(a.ref, a);

  const ncol = ws.columnCount;
  const mantidas: ExcelJS.CellValue[][] = [];
  const fills: (ExcelJS.Fill | undefined)[][] = [];
  const saiu: string[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const ref = norm(row.getCell(10).value);
    const a = jaTem.get(ref);
    if (a) { saiu.push(`${row.getCell(10).value}  (${a.modelo ?? "?"}${a.inativo ? ", inativo" : ""})`); return; }
    mantidas.push(Array.from({ length: ncol }, (_, c) => row.getCell(c + 1).value));
    fills.push(Array.from({ length: ncol }, (_, c) => row.getCell(c + 1).fill));
  });

  // apaga as linhas de dados e regrava renumerando as fórmulas
  ws.spliceRows(2, ws.rowCount - 1);
  mantidas.forEach((vals, i) => {
    const n = i + 2;
    const row = ws.getRow(n);
    vals.forEach((v, c) => {
      const cell = row.getCell(c + 1);
      if (v && typeof v === "object" && "formula" in v) {
        const f = String((v as any).formula).replace(/\b([A-Z]{1,2})\d+\b/g, (_m, col) => `${col}${n}`);
        cell.value = { formula: f } as any;
      } else cell.value = v;
      if (c === 11 || c === 24 || c === 22 || c === 9) cell.numFmt = "@";
      const fl = fills[i][c];
      if (fl && (fl as any).pattern === "solid") cell.fill = fl;
    });
    row.commit();
  });

  const saida = path.join(path.dirname(arq), path.basename(arq, ".xlsx") + "_FILTRADO.xlsx");
  await wb.xlsx.writeFile(saida);
  console.log(`Planilha: ${lista.length} referências. Já existem no banco: ${saiu.length}. Ficaram: ${mantidas.length}.`);
  console.log("Saíram:\n" + saiu.join("\n"));
  console.log(`\nGerado: ${saida}`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
