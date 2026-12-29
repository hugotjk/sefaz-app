import { NextResponse } from "next/server";
import { listarModelos } from "@/lib/pedido-modelos";

export const dynamic = "force-dynamic";
export async function GET() { return NextResponse.json({ modelos: await listarModelos() }); }
