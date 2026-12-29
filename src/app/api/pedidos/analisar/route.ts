import { NextRequest, NextResponse } from "next/server";
import { analisarPlanilha } from "@/lib/pedido-importar";
import { lerAdidas, lojaGrupoDoNome } from "@/lib/pedido-adidas";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Lê a planilha e devolve o que reconheceu (sem gravar nada). */
export async function POST(req: NextRequest) {
  const fd = await req.formData();
  const arq = fd.get("arquivo");
  if (!(arq instanceof File)) return NextResponse.json({ error: "Envie a planilha (.xlsx)." }, { status: 400 });
  if (!/\.xlsx$/i.test(arq.name)) return NextResponse.json({ error: "Use o formato .xlsx." }, { status: 400 });
  try {
    const buf = Buffer.from(await arq.arrayBuffer());
    const ad = await lerAdidas(buf);
    if (ad.ehAdidas) {
      const g = lojaGrupoDoNome(arq.name);
      return NextResponse.json({ layout: "adidas", arquivo: arq.name, loja: g.loja, grupo: g.grupo, revisao: g.revisao, totalProdutos: ad.produtos.length, pecas: ad.pecas, valor: Math.round(ad.valor * 100) / 100 });
    }
    const a = await analisarPlanilha(buf);
    const antigos = (await prisma.pedido.findMany({ distinct: ["modelo"], select: { modelo: true } })).map((f) => f.modelo);
    const pdv = (await prisma.produto.findMany({ distinct: ["modeloNome"], where: { modeloNome: { not: null } }, select: { modeloNome: true } })).map((m) => m.modeloNome as string);
    const modelos = Array.from(new Set([...antigos, ...pdv])).sort((x, y) => x.localeCompare(y, "pt-BR"));
    // tipo de loja (marca) pelo CNPJ, do cadastro de lojas
    const cnpjs = a.lojas.map((l) => l.cnpj).filter(Boolean) as string[];
    const refs = cnpjs.length ? await prisma.lojaReferencia.findMany({ where: { cnpj: { in: cnpjs } }, select: { cnpj: true, tipoLoja: true, status: true } }) : [];
    const ref = new Map(refs.map((r) => [r.cnpj, r]));
    const lojas = a.lojas.map((l) => ({ ...l, tipoLoja: (l.cnpj && ref.get(l.cnpj)?.tipoLoja) || null, ativa: l.cnpj ? ref.get(l.cnpj)?.status !== "INATIVO" : true }));
    return NextResponse.json({
      layout: a.layout, abas: a.abasLidas, grupos: a.grupos, tamanhos: a.tamanhos, lojas, avisos: a.avisos,
      totalProdutos: a.produtos.length, totalPecasGrupo: a.totalPecas, modelos,
      amostra: a.produtos.slice(0, 5).map((p) => ({ ref: p.ref, descricao: p.descricao, cor: p.cor, custo: p.custo, pdv: p.pdv, qtd: p.qtd })),
    });
  } catch (e: any) {
    return NextResponse.json({ error: `Não consegui ler a planilha: ${e?.message ?? e}` }, { status: 400 });
  }
}
