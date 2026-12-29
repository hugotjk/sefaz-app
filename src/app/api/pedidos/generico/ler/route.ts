import { NextRequest, NextResponse } from "next/server";
import { abrirPlanilha, lerComReceita, type Receita } from "@/lib/pedido-generico";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Lê a planilha com a configuração escolhida e devolve o resumo por loja (sem gravar nada). */
export async function POST(req: NextRequest) {
  const fd = await req.formData(); const arq = fd.get("arquivo");
  let receita: Receita; try { receita = JSON.parse(String(fd.get("receita") ?? "")); } catch { return NextResponse.json({ error: "Configuração inválida." }, { status: 400 }); }
  if (!(arq instanceof File)) return NextResponse.json({ error: "Envie a planilha (.xlsx)." }, { status: 400 });
  try {
    const abas = await abrirPlanilha(Buffer.from(await arq.arrayBuffer()));
    const aba = abas.find((a) => a.nome === receita.aba); if (!aba) return NextResponse.json({ error: "Aba não encontrada." }, { status: 400 });
    const l = lerComReceita(aba, receita);
    return NextResponse.json({ pecas: l.pecas, valor: l.valor, produtos: l.produtos, avisos: l.avisos, lojas: l.lojas.map((x) => ({ loja: x.loja, produtos: x.produtos.length, pecas: x.pecas, valor: x.valor })) });
  } catch (e: any) { return NextResponse.json({ error: `Não consegui ler: ${e?.message ?? e}` }, { status: 400 }); }
}
