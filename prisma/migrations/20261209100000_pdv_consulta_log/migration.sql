-- Registro das consultas do app à API do PDV (para o relatório de consultas)
CREATE TABLE "PdvConsultaLog" (
    "id" BIGSERIAL NOT NULL,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origem" TEXT NOT NULL,
    "metodo" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "status" INTEGER,
    "duracaoMs" INTEGER NOT NULL,
    "erro" TEXT,

    CONSTRAINT "PdvConsultaLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PdvConsultaLog_em_idx" ON "PdvConsultaLog"("em");
