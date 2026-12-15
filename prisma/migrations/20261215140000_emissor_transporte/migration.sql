-- Transporte opcional na devolução + transportadoras salvas
ALTER TABLE "EmissaoNfe" ADD COLUMN "transporte" JSONB;
ALTER TABLE "EmissaoRascunho" ADD COLUMN "transporte" JSONB;

CREATE TABLE "EmissorTransportadora" (
    "cnpj" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ie" TEXT,
    "endereco" TEXT,
    "municipio" TEXT,
    "uf" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmissorTransportadora_pkey" PRIMARY KEY ("cnpj")
);
