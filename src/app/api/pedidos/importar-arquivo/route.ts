import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { lerAdidas } from "@/lib/pedido-adidas";
import { slugUnico } from "@/lib/pedido-slug";
import { gravarLoja, guardarOriginal, type Modo } from "@/lib/pedido-gravar";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Um arquivo = uma loja. Campos: arquivo, loja, grupo?, modo (novo|substituir|somar), pedidoId? (senão cria com modelo/nome/colecao/data). */
export async function POST(req: NextRequest) {
  const fd = await req.formData();
  const arq = fd.get("arquivo");
  const loja = String(fd.get("loja") ?? "").trim().toUpperCase();
  const grupo = String(fd.get("grupo") ?? "").trim().toUpperCase() || null;
  const modo = String(fd.get("modo") ?? "novo") as Modo;
  if (!(arq instanceof File) || !loja) return NextResponse.json({ error: "Informe o arquivo e a loja." }, { status: 400 });
  if (!["novo", "substituir", "somar"].includes(modo)) return NextResponse.json({ error: "Modo inválido." }, { status: 400 });
  const buf = Buffer.from(await arq.arrayBuffer());
  const leitura = await lerAdidas(buf);
  if (!leitura.ehAdidas || !leitura.produtos.length) return NextResponse.json({ error: `${arq.name}: não reconheci produtos com quantidade neste arquivo.` }, { status: 400 });

  let pedidoId = String(fd.get("pedidoId") ?? "").trim();
  if (pedidoId) {
    if (!(await prisma.pedido.findUnique({ where: { id: pedidoId }, select: { id: true } }))) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
  } else {
    const modelo = String(fd.get("modelo") ?? "").trim(); const colecaoIn = String(fd.get("colecao") ?? "").trim();
    const nome = String(fd.get("nome") ?? "").trim() || [modelo, colecaoIn].filter(Boolean).join(" ");
    if (!modelo || !nome) return NextResponse.json({ error: "Informe o modelo do pedido." }, { status: 400 });
    const dataStr = String(fd.get("data") ?? "").trim();
    const ped = await prisma.pedido.create({ data: { slug: await slugUnico(nome), modelo, nome, colecao: String(fd.get("colecao") ?? "").trim() || null, status: "FEITO", dataPedido: dataStr ? new Date(dataStr) : new Date() } });
    pedidoId = ped.id;
  }
  const r = await gravarLoja({ pedidoId, loja, grupo, modo, produtos: leitura.produtos });
  const avisos: string[] = [];
  try { await guardarOriginal(pedidoId, loja, buf); } catch (e: any) { avisos.push(`planilha original não guardada: ${e?.message ?? e}`); }
  return NextResponse.json({ pedidoId, ...r, avisos });
}
