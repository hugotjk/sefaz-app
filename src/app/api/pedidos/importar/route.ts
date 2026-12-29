import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { analisarPlanilha } from "@/lib/pedido-importar";
import { b2Put } from "@/lib/b2";
import { slugUnico } from "@/lib/pedido-slug";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Grava o pedido. Campos: arquivo, modelo, nome, colecao?, data?, lojas (JSON: [{codigo, grupo}]).
 * A quantidade de cada grupo é copiada para TODAS as lojas daquele grupo (todas compram igual).
 */
export async function POST(req: NextRequest) {
  const fd = await req.formData();
  const arq = fd.get("arquivo");
  const modelo = String(fd.get("modelo") ?? "").trim();
  const nome = String(fd.get("nome") ?? "").trim();
  if (!(arq instanceof File) || !modelo || !nome) return NextResponse.json({ error: "Informe a planilha, o modelo e o nome do pedido." }, { status: 400 });
  const colecao = String(fd.get("colecao") ?? "").trim() || null;
  const dataStr = String(fd.get("data") ?? "").trim();
  let lojas: { codigo: string; grupo: string | null; sugerido?: string | null }[] = [];
  try { lojas = JSON.parse(String(fd.get("lojas") ?? "[]")); } catch { return NextResponse.json({ error: "Lista de lojas inválida." }, { status: 400 }); }

  const buf = Buffer.from(await arq.arrayBuffer());
  const a = await analisarPlanilha(buf);
  if (!a.produtos.length) return NextResponse.json({ error: "Nenhum produto reconhecido nesta planilha." }, { status: 400 });

  const porGrupo: Record<string, string[]> = {};
  for (const l of lojas) if (l.grupo) (porGrupo[l.grupo] ??= []).push(l.codigo);
  const avisos: string[] = [];
  for (const g of a.grupos) if (!porGrupo[g]) avisos.push(`${g}: nenhuma loja marcada; as quantidades ficaram guardadas no próprio grupo.`);

  // totais (peças × lojas; valor a custo)
  let pecas = 0, valor = 0;
  const qtdRows: { idx: number; loja: string; grupo: string; tamanhos: Record<string, number>; total: number }[] = [];
  a.produtos.forEach((p, idx) => {
    for (const [g, tams] of Object.entries(p.qtd)) {
      const total = Object.values(tams).reduce((x, y) => x + y, 0); if (!total) continue;
      for (const loja of porGrupo[g] ?? [g]) {
        qtdRows.push({ idx, loja, grupo: g, tamanhos: tams, total });
        pecas += total; valor += total * (p.custo ?? 0);
      }
    }
  });

  const pedido = await prisma.pedido.create({
    data: {
      slug: await slugUnico(nome), modelo, nome, colecao, status: "FEITO", dataPedido: dataStr ? new Date(dataStr) : new Date(),
      arquivoNome: arq.name, totalPecas: pecas, totalValor: Math.round(valor * 100) / 100,
      grupos: { final: porGrupo, sugerido: Object.fromEntries(lojas.filter((l) => l.sugerido).map((l) => [l.codigo, l.sugerido])) },
    },
  });
  // produtos em lotes (ids gerados aqui para ligar as quantidades)
  const ids = a.produtos.map(() => crypto.randomUUID());
  for (let i = 0; i < a.produtos.length; i += 500) {
    await prisma.pedidoProduto.createMany({
      data: a.produtos.slice(i, i + 500).map((p, k) => ({
        id: ids[i + k], pedidoId: pedido.id, ref: p.ref, descricao: p.descricao, cor: p.cor, grupoProduto: p.grupoProduto,
        custo: p.custo, pdv: p.pdv, extras: Object.keys(p.extras).length ? p.extras : undefined,
      })),
    });
  }
  for (let i = 0; i < qtdRows.length; i += 2000) {
    await prisma.pedidoQtd.createMany({
      data: qtdRows.slice(i, i + 2000).map((q) => ({ pedidoProdutoId: ids[q.idx], loja: q.loja, grupo: q.grupo, tamanhos: q.tamanhos, total: q.total })),
    });
  }
  try {
    const chave = `pedidos/${pedido.id}/original.xlsx`;
    await b2Put(chave, buf, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    await prisma.pedido.update({ where: { id: pedido.id }, data: { arquivoChave: chave } });
  } catch (e: any) { avisos.push(`Pedido gravado, mas a planilha original não foi guardada: ${e?.message ?? e}`); }
  return NextResponse.json({ id: pedido.id, produtos: a.produtos.length, pecas, valor: Math.round(valor * 100) / 100, avisos });
}
