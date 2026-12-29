import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { abrirPlanilha, lerComReceita, assinatura, type Receita } from "@/lib/pedido-generico";
import { gravarLoja, guardarOriginal, type Modo } from "@/lib/pedido-gravar";
import { slugUnico } from "@/lib/pedido-slug";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Grava o pedido lido com a configuração escolhida.
 * Campos: arquivo, receita (JSON), pedidoId? (senão cria com modelo/nome/colecao/data),
 * acoes? (JSON {loja: "substituir"|"somar"|"pular"}) para lojas que já existem, salvarReceita? (nome).
 */
export async function POST(req: NextRequest) {
  const fd = await req.formData(); const arq = fd.get("arquivo");
  let receita: Receita; try { receita = JSON.parse(String(fd.get("receita") ?? "")); } catch { return NextResponse.json({ error: "Configuração inválida." }, { status: 400 }); }
  const acoes: Record<string, string> = (() => { try { return JSON.parse(String(fd.get("acoes") ?? "{}")); } catch { return {}; } })();
  if (!(arq instanceof File)) return NextResponse.json({ error: "Envie a planilha (.xlsx)." }, { status: 400 });
  const buf = Buffer.from(await arq.arrayBuffer());
  const abas = await abrirPlanilha(buf); const aba = abas.find((a) => a.nome === receita.aba);
  if (!aba) return NextResponse.json({ error: "Aba não encontrada." }, { status: 400 });
  const l = lerComReceita(aba, receita);
  if (!l.lojas.length) return NextResponse.json({ error: l.avisos[0] ?? "Nada para importar." }, { status: 400 });

  let pedidoId = String(fd.get("pedidoId") ?? "").trim(); let existentes = new Set<string>();
  if (pedidoId) {
    if (!(await prisma.pedido.findUnique({ where: { id: pedidoId }, select: { id: true } }))) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
    const r = await prisma.$queryRawUnsafe<{ loja: string }[]>(`SELECT DISTINCT q.loja FROM "PedidoQtd" q JOIN "PedidoProduto" p ON p.id = q."pedidoProdutoId" WHERE p."pedidoId" = $1`, pedidoId);
    existentes = new Set(r.map((x) => x.loja));
    const faltam = l.lojas.filter((x) => existentes.has(x.loja) && !["substituir", "somar", "pular"].includes(acoes[x.loja]));
    if (faltam.length) return NextResponse.json({ error: `Escolha substituir, somar ou pular para: ${faltam.map((x) => x.loja).join(", ")}.` }, { status: 400 });
  } else {
    const modelo = String(fd.get("modelo") ?? "").trim(); const colecao = String(fd.get("colecao") ?? "").trim();
    const nome = String(fd.get("nome") ?? "").trim() || [modelo, colecao].filter(Boolean).join(" ");
    if (!modelo) return NextResponse.json({ error: "Informe o modelo do pedido." }, { status: 400 });
    const dataStr = String(fd.get("data") ?? "").trim();
    const ped = await prisma.pedido.create({ data: { slug: await slugUnico(nome), modelo, nome, colecao: colecao || null, status: "FEITO", dataPedido: dataStr ? new Date(dataStr) : new Date() } });
    pedidoId = ped.id;
  }
  let pecas = 0, produtos = 0; const puladas: string[] = [];
  for (const x of l.lojas) {
    const jaTem = existentes.has(x.loja); const acao = acoes[x.loja];
    if (jaTem && acao === "pular") { puladas.push(x.loja); continue; }
    const modo: Modo = jaTem ? (acao as Modo) : "novo";
    const r = await gravarLoja({ pedidoId, loja: x.loja, grupo: null, modo, produtos: x.produtos });
    pecas += r.pecas; produtos = Math.max(produtos, r.produtos);
  }
  await guardarOriginal(pedidoId, "arquivo", buf).catch(() => {});
  const nomeReceita = String(fd.get("salvarReceita") ?? "").trim();
  if (nomeReceita) {
    const modelo = String(fd.get("modelo") ?? "").trim() || (await prisma.pedido.findUnique({ where: { id: pedidoId }, select: { modelo: true } }))?.modelo || "";
    await prisma.pedidoReceita.create({ data: { modelo, nome: nomeReceita, mapeamento: { assinatura: assinatura(aba, receita.linhaCab), receita } as any } });
  }
  return NextResponse.json({ pedidoId, pecas, produtos, lojas: l.lojas.length - puladas.length, puladas });
}
