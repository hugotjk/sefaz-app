import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

/**
 * Busca de nota original (recebida do fornecedor) para a devolução.
 *  GET ?loja=&fornecedor=&numero=  -> até 5 notas mais recentes (saída do fornecedor p/ uma loja cadastrada no emissor)
 *  GET ?id=                        -> XML completo da nota
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const id = p.get("id");
  if (id) {
    const n = await prisma.note.findUnique({ where: { id }, select: { xmlCompleto: true } });
    if (!n?.xmlCompleto) return NextResponse.json({ error: "XML completo ainda não disponível para esta nota." }, { status: 404 });
    return NextResponse.json({ xml: n.xmlCompleto });
  }

  const loja = (p.get("loja") ?? "").trim();
  const forn = (p.get("fornecedor") ?? "").trim();
  const num = (p.get("numero") ?? "").replace(/\D/g, "");
  if (!loja && !forn && !num) return NextResponse.json({ notas: [] });

  const lojas = await prisma.emissorLoja.findMany({
    where: loja ? { razaoSocial: { contains: loja, mode: "insensitive" } } : {},
    select: { cnpj: true, razaoSocial: true },
  });
  const nomePorCnpj = new Map(lojas.map((l) => [l.cnpj, l.razaoSocial]));
  if (!lojas.length) return NextResponse.json({ notas: [] });

  const notas = await prisma.note.findMany({
    where: {
      cnpjDestino: { in: lojas.map((l) => l.cnpj) },
      status: "AUTORIZADA",
      tipoOperacao: { not: "Entrada" },
      ...(forn ? { emitenteNome: { contains: forn, mode: "insensitive" } } : {}),
      ...(num ? { numero: { contains: num } } : {}),
    },
    orderBy: { dataEmissao: "desc" },
    take: 5,
    select: { id: true, cnpjDestino: true, emitenteNome: true, numero: true, serie: true, valorTotal: true, dataEmissao: true, xmlCompleto: true },
  });

  return NextResponse.json({
    notas: notas.map((n) => ({
      id: n.id,
      loja: nomePorCnpj.get(n.cnpjDestino) ?? n.cnpjDestino,
      fornecedor: n.emitenteNome ?? "",
      numero: n.numero ?? "",
      serie: n.serie ?? "",
      valor: n.valorTotal ? Number(n.valorTotal) : 0,
      data: n.dataEmissao,
      xmlPendente: !n.xmlCompleto,
    })),
  });
}
