/**
 * Diagnóstico (SÓ LEITURA): por que itens de uma nota não aparecem em "Conferência de Produtos Sem Cadastro".
 *   npx tsx --env-file=.env scripts/diag-nota-itens.ts <CHAVE_DE_ACESSO_44_DIGITOS>
 */
import { PrismaClient } from "@prisma/client";
import { EMPRESAS_BANIDAS } from "../src/lib/identificar-produto";

const prisma = new PrismaClient();

async function main() {
  const chave = (process.argv[2] ?? "").replace(/\D/g, "");
  if (chave.length !== 44) throw new Error("Informe a chave de acesso (44 dígitos).");

  const nota = await prisma.note.findFirst({
    where: { chaveAcesso: chave },
    select: { id: true, emitenteNome: true, tipoOperacao: true, dataEmissao: true, xmlCompleto: true, certificateId: true, tentativasXml: true },
  });
  if (!nota) { console.log("Nota NÃO está no banco."); return; }
  console.log("NOTA:", { emitente: nota.emitenteNome, tipoOperacao: nota.tipoOperacao, dataEmissao: nota.dataEmissao, xmlCompleto: nota.xmlCompleto ? `sim (${nota.xmlCompleto.length} caracteres)` : "NÃO (vazio)", tentativasXml: nota.tentativasXml });
  console.log("Fornecedor banido?", nota.emitenteNome ? EMPRESAS_BANIDAS.includes(nota.emitenteNome) : false);
  console.log("tipoOperacao = 'Entrada'?", nota.tipoOperacao === "Entrada", "(Entrada nunca aparece no relatório)");

  const itens = await prisma.notaItem.findMany({
    where: { noteId: nota.id },
    select: { codigoProduto: true, descricao: true, ean: true, modeloIdentificado: true, referenciaFornecedorIdentificada: true, referenciaComRegraEspecifica: true, temCadastro: true },
    orderBy: { codigoProduto: "asc" },
  });
  console.log(`\nITENS no banco: ${itens.length}`);
  for (const i of itens) {
    console.log(`${i.temCadastro ? "COM cadastro" : "SEM cadastro"} | cod ${i.codigoProduto} | ref=${i.referenciaFornecedorIdentificada ?? "-"} | modelo=${i.modeloIdentificado ?? "-"} | regraRef=${i.referenciaComRegraEspecifica} | ean=${i.ean ?? "-"}`);
  }

  if (nota.emitenteNome) {
    const regra = await prisma.notaItem.count({
      where: { modeloIdentificado: { not: null }, referenciaComRegraEspecifica: true, note: { emitenteNome: nota.emitenteNome } },
    });
    console.log(`\nItens deste fornecedor com regra COMPLETA (modelo + referência): ${regra}`);
    console.log(regra > 0 ? "=> fornecedor TEM regra completa (aparece na lista principal)" : "=> fornecedor SEM regra completa: aparece só nos avisos 'sem regra' do topo, não na lista");
  }
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
