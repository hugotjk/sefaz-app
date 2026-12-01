-- Produto inativo no PDV (campo Inativo da API de produtos)
ALTER TABLE "Produto" ADD COLUMN "inativo" BOOLEAN NOT NULL DEFAULT false;
