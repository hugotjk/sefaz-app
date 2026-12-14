import { NextRequest, NextResponse } from "next/server";
import { linhasDetalhe, type TipoLinha } from "@/lib/base-compacta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const tipo = sp.get("tipo") as TipoLinha;
    if (!["venda", "compra", "transf"].includes(tipo)) return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
    const loja = sp.get("lojaId");
    const r = await linhasDetalhe(sp.get("rede") ?? "", sp.get("ref") ?? "", tipo, loja ? Number(loja) : null, {
      dias: sp.get("dias") ? Number(sp.get("dias")) : undefined,
      ini: sp.get("ini") ?? undefined,
      fim: sp.get("fim") ?? undefined,
    });
    return NextResponse.json(r);
  } catch (err: any) {
    console.error("[produtos/linhas]", err);
    return NextResponse.json({ error: err?.message ?? "Erro ao listar as linhas." }, { status: 500 });
  }
}
