-- Controle da rotina pdv-sync-alterados (só reconsulta no PDV o que mudou)
ALTER TABLE "Produto" ADD COLUMN IF NOT EXISTS "variacoesDataPdv" TIMESTAMP(3);
ALTER TABLE "Produto" ADD COLUMN IF NOT EXISTS "precosDataPdv" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "Produto_dataAtualizacaoPdv_idx" ON "Produto"("dataAtualizacaoPdv");

-- Estado inicial (só a janela que a rotina olha: alterados entre 7 e 2 dias atrás). Produtos que já têm
-- EAN em todas as variações / preço ficam "em dia". Os dos últimos 2 dias são reprocessados uma vez.
-- (A versão anterior varria a tabela inteira e derrubou a conexão: P1017.)
UPDATE "Produto" p
   SET "variacoesDataPdv" = p."dataAtualizacaoPdv"
 WHERE p."dataAtualizacaoPdv" >= NOW() - INTERVAL '7 days'
   AND p."dataAtualizacaoPdv" < NOW() - INTERVAL '2 days'
   AND EXISTS (SELECT 1 FROM "VariacaoProduto" v WHERE v."produtoId" = p.id)
   AND NOT EXISTS (SELECT 1 FROM "VariacaoProduto" v WHERE v."produtoId" = p.id AND v.ean IS NULL);

UPDATE "Produto" p
   SET "precosDataPdv" = p."dataAtualizacaoPdv"
 WHERE p."dataAtualizacaoPdv" >= NOW() - INTERVAL '7 days'
   AND p."dataAtualizacaoPdv" < NOW() - INTERVAL '2 days'
   AND EXISTS (SELECT 1 FROM "VariacaoProduto" v JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id WHERE v."produtoId" = p.id);
