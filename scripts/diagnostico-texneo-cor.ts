/**
 * Diagnóstico SOMENTE LEITURA (Texneo+): por que um item da Next Eleven continua "sem cadastro".
 * Mostra os itens de nota da referência (cor da nota -> chave) e os produtos/variações do PDV
 * (modelo, ativo, cor -> chave). O item só fecha cadastro se houver EAN no PDV OU ref+modelo TEXNEO+ ativo + MESMA chave de cor.
 * Uso: npx tsx --env-file=.env scripts/diagnostico-texneo-cor.ts CRF03.1
 */
import { prisma } from "../src/lib/db";
import { chaveCor, chaveCorDaNota, corBrutaNextEleven } from "../src/lib/next-eleven";

async function main() {
  const ref = (process.argv[2] ?? "").trim().toUpperCase();
  if (!ref) throw new Error("Informe a referência (ex.: CRF03.1).");
  const itens = await prisma.$queryRawUnsafe<any[]>(
    `SELECT ni."temCadastro" AS tem, ni.ean, ni."modeloIdentificado" AS modelo, ni.descricao, n."dataEmissao" AS emissao
       FROM "NotaItem" ni JOIN "Note" n ON n.id = ni."noteId"
      WHERE upper(trim(ni."referenciaFornecedorIdentificada")) = $1
      ORDER BY n."dataEmissao" DESC LIMIT 30`, ref);
  console.log(`=== Itens de nota com ref identificada "${ref}" (${itens.length}) ===`);
  for (const i of itens)
    console.log(`${i.tem ? "OK " : "SEM"} | modelo=[${i.modelo}] | ean=${i.ean} | cor nota=[${corBrutaNextEleven(i.descricao)}] chave=[${chaveCorDaNota(i.descricao)}] | ${String(i.emissao).slice(0, 10)}`);
  const vars = await prisma.$queryRawUnsafe<any[]>(
    `SELECT p.id, p."modeloNome" AS modelo, p.inativo, p."updatedAt" AS upd, p.nome, v."cor" AS cor, v."ean" AS ean, v."tamanho" AS tam
       FROM "Produto" p LEFT JOIN "VariacaoProduto" v ON v."produtoId" = p.id
      WHERE upper(trim(p."referenciaFornecedor")) = $1 ORDER BY p.id, v."tamanho"`, ref);
  console.log(`\n=== Produtos/variações no PDV com referência "${ref}" (${vars.length} linhas) ===`);
  for (const v of vars)
    console.log(`${v.id} | modelo=[${v.modelo}] | inativo=${v.inativo} | atualizado=${String(v.upd).slice(0, 16)} | cor=[${v.cor}] chave=[${chaveCor(v.cor)}] | tam=${v.tam} | ean=${v.ean}`);
  if (!vars.length) console.log("(nenhum produto com essa referência no banco do app: sincronização do PDV ainda não trouxe)");
}
main().catch((e) => console.error(e.message)).finally(() => prisma.$disconnect());
