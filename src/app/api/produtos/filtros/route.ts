import { NextRequest, NextResponse } from "next/server";
import { filtrosOpcoes } from "@/lib/base-compacta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const campo = req.nextUrl.searchParams.get("campo") ?? "";
    return NextResponse.json({ opcoes: await filtrosOpcoes(campo) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Erro ao listar filtros." }, { status: 500 });
  }
}
