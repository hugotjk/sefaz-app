import { NextRequest, NextResponse } from "next/server";
import { detalhe } from "@/lib/base-compacta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rede = sp.get("rede") ?? "";
    const ref = sp.get("ref") ?? "";
    if (!rede || !ref) return NextResponse.json({ error: "Informe rede e ref." }, { status: 400 });
    const r = await detalhe(rede, ref, {
      dias: sp.get("dias") ? Number(sp.get("dias")) : undefined,
      ini: sp.get("ini") ?? undefined,
      fim: sp.get("fim") ?? undefined,
    });
    return NextResponse.json(r);
  } catch (err: any) {
    console.error("[produtos/detalhe]", err);
    return NextResponse.json({ error: err?.message ?? "Erro ao abrir o produto." }, { status: 500 });
  }
}
