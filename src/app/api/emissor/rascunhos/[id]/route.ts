import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const r = await prisma.emissaoRascunho.findUnique({ where: { id: params.id } });
  if (!r) return NextResponse.json({ error: "Rascunho não encontrado." }, { status: 404 });
  return NextResponse.json({ rascunho: r });
}

/** Salva só a observação do rascunho. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}));
  const obs = typeof body.obs === "string" ? body.obs.trim().slice(0, 300) : "";
  const r = await prisma.emissaoRascunho.updateMany({ where: { id: params.id }, data: { obs: obs || null } });
  if (r.count === 0) return NextResponse.json({ error: "Rascunho não encontrado." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_: Request, { params }: { params: { id: string } }) {
  await prisma.emissaoRascunho.deleteMany({ where: { id: params.id } });
  return NextResponse.json({ ok: true });
}
