-- Controle da rotina pdv-sync-alterados (só reconsulta no PDV o que mudou)
ALTER TABLE "Produto" ADD COLUMN "variacoesDataPdv" TIMESTAMP(3);
ALTER TABLE "Produto" ADD COLUMN "precosDataPdv" TIMESTAMP(3);
CREATE INDEX "Produto_dataAtualizacaoPdv_idx" ON "Produto"("dataAtualizacaoPdv");

-- Estado inicial: produtos alterados há mais de 2 dias que já têm EAN em todas as variações / preço
-- ficam "em dia". Os alterados nos últimos 2 dias (a janela que a rotina antiga de preços recentes
-- cobria) são reprocessados uma vez.
UPDATE "Produto" p
   SET "variacoesDataPdv" = p."dataAtualizacaoPdv"
 WHERE p."dataAtualizacaoPdv" IS NOT NULL
   AND p."dataAtualizacaoPdv" < NOW() - INTERVAL '2 days'
   AND EXISTS (SELECT 1 FROM "VariacaoProduto" v WHERE v."produtoId" = p.id)
   AND NOT EXISTS (SELECT 1 FROM "VariacaoProduto" v WHERE v."produtoId" = p.id AND v.ean IS NULL);

UPDATE "Produto" p
   SET "precosDataPdv" = p."dataAtualizacaoPdv"
 WHERE p."dataAtualizacaoPdv" IS NOT NULL
   AND p."dataAtualizacaoPdv" < NOW() - INTERVAL '2 days'
   AND EXISTS (SELECT 1 FROM "VariacaoProduto" v JOIN "PrecoVariacao" pv ON pv."variacaoId" = v.id WHERE v."produtoId" = p.id);
