-- Acompanhamento da cobrança do crédito junto ao fornecedor (devoluções emitidas)
ALTER TABLE "EmissaoNfe"
  ADD COLUMN "creditoStatus" TEXT NOT NULL DEFAULT 'PENDENTE',
  ADD COLUMN "creditoObs" TEXT,
  ADD COLUMN "creditoAtualizadoEm" TIMESTAMP(3);
