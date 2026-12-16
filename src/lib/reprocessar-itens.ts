import { prisma } from "@/lib/db";
import { identificarModelo, identificarReferenciaFornecedor } from "@/lib/identificar-produto";
import { avaliarCadastroItens } from "@/lib/popular-nota-itens";
import { parseNFeXml } from "@/lib/parse-nfe-xml";

/**
 * Reprocessa NotaItem JÁ gravados com as regras ATUAIS: refaz modelo e referência do fornecedor
 * (identificar-produto.ts) e reavalia `temCadastro`. É o que o script `recalcular-fornecedores.ts`
 * fazia no PC; agora roda no servidor (Inngest: job diário + botão da Conferência de Produtos).
 *
 * Nunca desmarca `temCadastro` (true continua true): só marca quem passou a ter cadastro.
 * Quem "perderia" cadastro com a regra nova é só contado (campo `perderiam`) para conferência.
 */

export const CHAVE_STATUS_REPROCESSAR = "reprocessar-itens:status";

export type EscopoReprocessar = "pendentes" | "todos";

export interface StatusReprocessar {
  estado: "rodando" | "concluido" | "erro";
  escopo: EscopoReprocessar;
  total: number;
  vistos: number;
  atualizados: number; // itens com modelo/referência alterados
  viraramCadastro: number;
  perderiam: number;
  iniciadoEm: string;
  atualizadoEm: string;
  terminouEm?: string;
  erro?: string;
}

export async function lerStatusReprocessar(): Promise<StatusReprocessar | null> {
  const row = await prisma.syncState.findUnique({ where: { chave: CHAVE_STATUS_REPROCESSAR } });
  if (!row) return null;
  try {
    return JSON.parse(row.valor) as StatusReprocessar;
  } catch {
    return null;
  }
}

export async function gravarStatusReprocessar(s: StatusReprocessar): Promise<void> {
  const valor = JSON.stringify(s);
  await prisma.syncState.upsert({
    where: { chave: CHAVE_STATUS_REPROCESSAR },
    create: { chave: CHAVE_STATUS_REPROCESSAR, valor },
    update: { valor },
  });
}

export const filtroEscopo = (escopo: EscopoReprocessar) => (escopo === "pendentes" ? { temCadastro: false } : {});

export const contarItensReprocessar = (escopo: EscopoReprocessar) =>
  prisma.notaItem.count({ where: filtroEscopo(escopo) });

export interface ResultadoLote {
  vistos: number;
  atualizados: number;
  viraramCadastro: number;
  perderiam: number;
  ultimoId: string;
  fim: boolean;
}

export const TAMANHO_LOTE_REPROCESSAR = 200;

export async function reprocessarLote(escopo: EscopoReprocessar, cursor: string): Promise<ResultadoLote> {
  const itens = await prisma.notaItem.findMany({
    where: { ...filtroEscopo(escopo), id: { gt: cursor } },
    orderBy: { id: "asc" },
    take: TAMANHO_LOTE_REPROCESSAR,
    select: {
      id: true,
      noteId: true,
      codigoProduto: true,
      descricao: true,
      ean: true,
      infAdProd: true,
      modeloIdentificado: true,
      referenciaFornecedorIdentificada: true,
      referenciaComRegraEspecifica: true,
      temCadastro: true,
      note: { select: { emitenteNome: true } },
    },
  });
  if (itens.length === 0) return { vistos: 0, atualizados: 0, viraramCadastro: 0, perderiam: 0, ultimoId: cursor, fim: true };

  // infCpl (informações complementares) vem do XML da nota; só lê/parseia as notas deste lote.
  const noteIds = [...new Set(itens.map((i) => i.noteId))];
  const notas = await prisma.note.findMany({ where: { id: { in: noteIds } }, select: { id: true, xmlCompleto: true } });
  const infCplPorNota = new Map<string, string>();
  for (const n of notas) {
    try {
      infCplPorNota.set(n.id, parseNFeXml(n.xmlCompleto || "").informacoesComplementares || "");
    } catch {
      infCplPorNota.set(n.id, "");
    }
  }

  const recalc = itens.map((it) => {
    const emit = it.note.emitenteNome ?? "";
    const modelo = identificarModelo(emit, it.codigoProduto, it.descricao);
    const ref = identificarReferenciaFornecedor(
      emit,
      it.codigoProduto,
      it.descricao,
      infCplPorNota.get(it.noteId) ?? "",
      it.infAdProd ?? undefined
    );
    return { it, emit, modelo, referencia: ref.valor, comRegra: ref.comRegraEspecifica };
  });

  const flags = await avaliarCadastroItens(
    recalc.map((r) => ({
      ean: r.it.ean,
      referenciaFornecedor: r.referencia,
      modelo: r.modelo,
      emitente: r.emit,
      descricao: r.it.descricao,
    }))
  );

  let atualizados = 0;
  let viraramCadastro = 0;
  let perderiam = 0;
  const updates = [];
  for (let k = 0; k < recalc.length; k++) {
    const r = recalc[k];
    const mudou =
      r.referencia !== (r.it.referenciaFornecedorIdentificada ?? "") ||
      (r.modelo ?? "") !== (r.it.modeloIdentificado ?? "") ||
      r.comRegra !== r.it.referenciaComRegraEspecifica;
    const vira = !r.it.temCadastro && flags[k];
    if (r.it.temCadastro && !flags[k]) perderiam++;
    if (!mudou && !vira) continue;
    if (mudou) atualizados++;
    if (vira) viraramCadastro++;
    updates.push(
      prisma.notaItem.update({
        where: { id: r.it.id },
        data: {
          modeloIdentificado: r.modelo,
          referenciaFornecedorIdentificada: r.referencia,
          referenciaComRegraEspecifica: r.comRegra,
          temCadastro: r.it.temCadastro || flags[k],
        },
      })
    );
  }
  if (updates.length) await prisma.$transaction(updates);

  return {
    vistos: itens.length,
    atualizados,
    viraramCadastro,
    perderiam,
    ultimoId: itens[itens.length - 1].id,
    fim: itens.length < TAMANHO_LOTE_REPROCESSAR,
  };
}
