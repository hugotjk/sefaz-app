/**
 * SOMENTE LEITURA. Relatório das consultas do app (Resumido) à API do PDV, a partir da tabela
 * PdvConsultaLog (o registro começa quando a migration 20261209100000_pdv_consulta_log é aplicada).
 * Gera `relatorio-consultas-pdv.xlsx` na pasta onde você rodar: Resumo, Por dia, Por hora do dia,
 * Por endpoint, Picos por minuto e Erros. Horários no fuso de Brasília.
 *
 *   npx tsx --env-file=.env scripts/relatorio-consultas-pdv.ts            (últimos 30 dias)
 *   npx tsx --env-file=.env scripts/relatorio-consultas-pdv.ts --dias=7
 */
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const dias = Number((process.argv.find((a) => a.startsWith("--dias=")) ?? "--dias=30").split("=")[1]) || 30;
const TZ = "America/Sao_Paulo";

async function main() {
  const desde = new Date(Date.now() - dias * 86_400_000);
  const q = <T,>(sql: TemplateStringsArray, ...v: unknown[]) => prisma.$queryRaw<T[]>(sql as any, ...v);

  const [tot] = await q<{ n: bigint; ini: Date | null; fim: Date | null; seg: number | null }>`
    SELECT count(*) AS n, min(em) AS ini, max(em) AS fim, round(sum("duracaoMs")/1000.0) AS seg
    FROM "PdvConsultaLog" WHERE em >= ${desde}`;
  if (!tot || Number(tot.n) === 0) {
    console.log("Sem registros no período. O registro começa quando a migration é aplicada e o app é reiniciado.");
    return;
  }
  const porOrigem = await q<{ origem: string; n: bigint }>`
    SELECT origem, count(*) AS n FROM "PdvConsultaLog" WHERE em >= ${desde} GROUP BY 1 ORDER BY 2 DESC`;
  const porDia = await q<{ dia: string; n: bigint; erros: bigint; seg: number; media_ms: number; max_ms: number }>`
    SELECT to_char(em AT TIME ZONE ${TZ}, 'DD/MM/YYYY') AS dia, count(*) AS n,
           count(*) FILTER (WHERE status IS NULL OR status >= 400) AS erros,
           round(sum("duracaoMs")/1000.0) AS seg, round(avg("duracaoMs")) AS media_ms, max("duracaoMs") AS max_ms
    FROM "PdvConsultaLog" WHERE em >= ${desde}
    GROUP BY date_trunc('day', em AT TIME ZONE ${TZ}), 1 ORDER BY date_trunc('day', em AT TIME ZONE ${TZ})`;
  const porHora = await q<{ hora: number; n: bigint; media_ms: number }>`
    SELECT extract(hour FROM em AT TIME ZONE ${TZ})::int AS hora, count(*) AS n, round(avg("duracaoMs")) AS media_ms
    FROM "PdvConsultaLog" WHERE em >= ${desde} GROUP BY 1 ORDER BY 1`;
  const porEndpoint = await q<{ metodo: string; endpoint: string; n: bigint; erros: bigint; media_ms: number; max_ms: number }>`
    SELECT metodo, endpoint, count(*) AS n, count(*) FILTER (WHERE status IS NULL OR status >= 400) AS erros,
           round(avg("duracaoMs")) AS media_ms, max("duracaoMs") AS max_ms
    FROM "PdvConsultaLog" WHERE em >= ${desde} GROUP BY 1, 2 ORDER BY 3 DESC`;
  const picos = await q<{ minuto: string; n: bigint }>`
    SELECT to_char(date_trunc('minute', em AT TIME ZONE ${TZ}), 'DD/MM/YYYY HH24:MI') AS minuto, count(*) AS n
    FROM "PdvConsultaLog" WHERE em >= ${desde} GROUP BY date_trunc('minute', em AT TIME ZONE ${TZ}), 1 ORDER BY 2 DESC LIMIT 20`;
  const erros = await q<{ quando: string; origem: string; endpoint: string; status: number | null; ms: number; erro: string | null }>`
    SELECT to_char(em AT TIME ZONE ${TZ}, 'DD/MM/YYYY HH24:MI:SS') AS quando, origem, endpoint, status, "duracaoMs" AS ms, erro
    FROM "PdvConsultaLog" WHERE em >= ${desde} AND (status IS NULL OR status >= 400) ORDER BY em DESC LIMIT 500`;

  const wb = new ExcelJS.Workbook();
  const add = (nome: string, cols: string[], rows: unknown[][]) => {
    const ws = wb.addWorksheet(nome);
    ws.addRow(cols).font = { bold: true };
    rows.forEach((r) => ws.addRow(r.map((v) => (typeof v === "bigint" ? Number(v) : v))));
    ws.columns.forEach((c) => (c.width = 22));
    ws.getColumn(cols.length).width = nome === "Erros" ? 70 : 22;
  };
  const fmt = (d: Date | null) => (d ? d.toLocaleString("pt-BR", { timeZone: TZ }) : "");
  add("Resumo", ["Item", "Valor"], [
    ["Período pedido (dias)", dias],
    ["Primeiro registro", fmt(tot.ini)],
    ["Último registro", fmt(tot.fim)],
    ["Total de requisições", tot.n],
    ["Tempo somado das requisições (s)", tot.seg],
    ["Requisições com erro", porDia.reduce((a, d) => a + Number(d.erros), 0)],
    ...porOrigem.map((o) => [`Origem: ${o.origem}`, o.n]),
  ]);
  add("Por dia", ["Dia", "Requisições", "Com erro", "Tempo somado (s)", "Média (ms)", "Maior (ms)"],
    porDia.map((d) => [d.dia, d.n, d.erros, d.seg, d.media_ms, d.max_ms]));
  add("Por hora do dia", ["Hora (Brasília)", "Requisições", "Média (ms)"], porHora.map((h) => [h.hora, h.n, h.media_ms]));
  add("Por endpoint", ["Método", "Endpoint", "Requisições", "Com erro", "Média (ms)", "Maior (ms)"],
    porEndpoint.map((e) => [e.metodo, e.endpoint, e.n, e.erros, e.media_ms, e.max_ms]));
  add("Picos por minuto", ["Minuto", "Requisições"], picos.map((p) => [p.minuto, p.n]));
  add("Erros", ["Quando", "Origem", "Endpoint", "Status", "Duração (ms)", "Erro"],
    erros.map((e) => [e.quando, e.origem, e.endpoint, e.status ?? "sem resposta", e.ms, e.erro ?? ""]));
  await wb.xlsx.writeFile("relatorio-consultas-pdv.xlsx");
  console.log(`Total ${tot.n} requisições de ${fmt(tot.ini)} a ${fmt(tot.fim)}. Gerado: relatorio-consultas-pdv.xlsx`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
