import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { cancelarEmissao, consultarEmissao, emitir, enviarCartaCorrecao, type CartaCorrecao } from "@/lib/emissor-envio";
import { gerarDanfePadrao as gerarDanfePdf } from "@/lib/danfe-padrao";
import { parseNFeXml } from "@/lib/parse-nfe-xml";
import { contentDisposition, nomeArquivoNota } from "@/lib/nome-arquivo-nota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download: ?tipo=xml (autorizado, ou assinado se ainda não autorizada) | danfe */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const e = await prisma.emissaoNfe.findUnique({ where: { id: params.id } });
  if (!e) return NextResponse.json({ error: "Não encontrada." }, { status: 404 });
  const tipo = req.nextUrl.searchParams.get("tipo") ?? "xml";
  const prefixo = e.ambiente === 2 ? "HOMOLOG_" : "";
  const loja = await prisma.emissorLoja.findUnique({ where: { cnpj: e.lojaCnpj }, select: { razaoSocial: true } });
  const nome = (ext: "xml" | "pdf", sufixo = "") =>
    nomeArquivoNota({ razaoSocial: loja?.razaoSocial ?? e.lojaCnpj, serie: e.serie, numero: e.numero, caso: e.caso, ext, prefixo, sufixo });
  if (tipo === "danfe") {
    if (!e.xmlAutorizado) return NextResponse.json({ error: "A nota ainda não foi autorizada." }, { status: 400 });
    const pdf = await gerarDanfePdf(parseNFeXml(e.xmlAutorizado));
    return new NextResponse(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": contentDisposition(req.nextUrl.searchParams.get("ver") === "1" ? "inline" : "attachment", nome("pdf")) },
    });
  }
  if (tipo === "cartas") {
    const cartas = ((e.cartasCorrecao as unknown as CartaCorrecao[] | null) ?? []).map(({ xml, ...c }) => c);
    return NextResponse.json({ cartas });
  }
  if (tipo === "cce") {
    const seq = Number(req.nextUrl.searchParams.get("seq"));
    const c = ((e.cartasCorrecao as unknown as CartaCorrecao[] | null) ?? []).find((x) => x.seq === seq);
    if (!c) return NextResponse.json({ error: "Carta não encontrada." }, { status: 404 });
    return new NextResponse(c.xml, {
      headers: { "Content-Type": "application/xml", "Content-Disposition": contentDisposition("attachment", nome("xml", `_cce${seq}`)) },
    });
  }
  if (tipo === "cancelamento") {
    if (!e.xmlCancelamento) return NextResponse.json({ error: "Nota não cancelada." }, { status: 400 });
    return new NextResponse(e.xmlCancelamento, {
      headers: { "Content-Type": "application/xml", "Content-Disposition": contentDisposition("attachment", nome("xml", "_cancelamento")) },
    });
  }
  const xml = e.xmlAutorizado ?? e.xmlAssinado;
  if (!xml) return NextResponse.json({ error: "Sem XML." }, { status: 404 });
  return new NextResponse(xml, {
    headers: { "Content-Type": "application/xml", "Content-Disposition": contentDisposition("attachment", nome("xml")) },
  });
}

/** acao: consultar (situação na SEFAZ pela chave) | reenviar (mesmos dados e número) */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { acao, justificativa, texto } = await req.json().catch(() => ({}));
  try {
    if (acao === "cancelar") return NextResponse.json({ emissao: await cancelarEmissao(params.id, String(justificativa ?? "")) });
    if (acao === "carta") return NextResponse.json({ emissao: await enviarCartaCorrecao(params.id, String(texto ?? "")) });
    if (acao === "consultar") return NextResponse.json({ emissao: await consultarEmissao(params.id) });
    if (acao === "reenviar") {
      const e = await prisma.emissaoNfe.findUnique({ where: { id: params.id } });
      if (!e) return NextResponse.json({ error: "Não encontrada." }, { status: 404 });
      if (!["REJEITADA", "INCERTA"].includes(e.status))
        return NextResponse.json({ error: "Só é possível reenviar notas rejeitadas." }, { status: 400 });
      if (e.status === "INCERTA") await consultarEmissao(params.id); // evita duplicar
      const atual = await prisma.emissaoNfe.findUniqueOrThrow({ where: { id: params.id } });
      if (atual.status !== "REJEITADA") return NextResponse.json({ emissao: atual });
      const emissao = await emitir({
        xmlOriginal: e.xmlOriginal, selecao: e.selecao as any, caso: e.caso, infCpl: e.infCpl,
        contador: e.contador, transporte: (e.transporte as any) ?? null, ambiente: e.ambiente as 1 | 2, emissaoId: e.id,
      });
      return NextResponse.json({ emissao });
    }
    return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Erro." }, { status: 400 });
  }
}

const STATUS_CREDITO = ["PENDENTE", "COBRADO", "PAGO", "CONTESTADO"];

/** Marca o andamento da cobrança do crédito ao fornecedor (não altera nada fiscal). */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const b = await req.json().catch(() => ({}));
  const data: { creditoStatus?: string; creditoObs?: string | null; creditoAtualizadoEm: Date } = { creditoAtualizadoEm: new Date() };
  if (b.creditoStatus !== undefined) {
    if (!STATUS_CREDITO.includes(b.creditoStatus)) return NextResponse.json({ error: "Status inválido." }, { status: 400 });
    data.creditoStatus = b.creditoStatus;
  }
  if (b.creditoObs !== undefined) data.creditoObs = String(b.creditoObs).trim().slice(0, 300) || null;
  try {
    const e = await prisma.emissaoNfe.update({
      where: { id: params.id }, data, select: { id: true, creditoStatus: true, creditoObs: true, creditoAtualizadoEm: true },
    });
    return NextResponse.json({ emissao: e });
  } catch {
    return NextResponse.json({ error: "Não encontrada." }, { status: 404 });
  }
}
