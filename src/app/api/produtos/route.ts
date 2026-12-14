import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { buscar, CAMPOS_FILTRO, type CampoFiltro } from "@/lib/base-compacta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Busca de produtos. Filtro de data = "Alterado ou cadastrado em" (Produto.dataAtualizacaoPdv, do banco do app). */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const filtros: Partial<Record<CampoFiltro, string>> = {};
    for (const c of CAMPOS_FILTRO) {
      const v = sp.get(c);
      if (v) filtros[c as CampoFiltro] = v;
    }

    let chaves: string[] | undefined;
    const ini = sp.get("dataInicial");
    const fim = sp.get("dataFinal");
    if (ini || fim) {
      const gte = ini ? new Date(`${ini}T00:00:00-03:00`) : undefined;
      const lte = fim ? new Date(`${fim}T23:59:59.999-03:00`) : undefined;
      const rows = await prisma.produto.findMany({
        where: { dataAtualizacaoPdv: { gte, lte } },
        select: { id: true },
        take: 20000,
      });
      chaves = rows.map((r: { id: string }) => r.id);
    }

    const r = await buscar({ q: sp.get("q") ?? "", filtros, chaves });
    return NextResponse.json(r);
  } catch (err: any) {
    console.error("[produtos]", err);
    return NextResponse.json({ error: err?.message ?? "Erro ao consultar produtos." }, { status: 500 });
  }
}
