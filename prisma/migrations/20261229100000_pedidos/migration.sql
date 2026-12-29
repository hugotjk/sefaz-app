CREATE TABLE "PedidoReceita" (
    "id" TEXT NOT NULL,
    "fornecedor" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "mapeamento" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PedidoReceita_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PedidoReceita_fornecedor_idx" ON "PedidoReceita"("fornecedor");

CREATE TABLE "Pedido" (
    "id" TEXT NOT NULL,
    "fornecedor" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "colecao" TEXT,
    "dataPedido" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'FEITO',
    "receitaId" TEXT,
    "arquivoChave" TEXT,
    "arquivoNome" TEXT,
    "grupos" JSONB,
    "totalPecas" INTEGER NOT NULL DEFAULT 0,
    "totalValor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Pedido_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Pedido_fornecedor_idx" ON "Pedido"("fornecedor");
CREATE INDEX "Pedido_dataPedido_idx" ON "Pedido"("dataPedido");

CREATE TABLE "PedidoProduto" (
    "id" TEXT NOT NULL,
    "pedidoId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "descricao" TEXT,
    "cor" TEXT,
    "grupoProduto" TEXT,
    "custo" DECIMAL(14,4),
    "pdv" DECIMAL(14,2),
    "fotoChave" TEXT,
    "extras" JSONB,
    CONSTRAINT "PedidoProduto_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PedidoProduto_pedidoId_idx" ON "PedidoProduto"("pedidoId");
CREATE INDEX "PedidoProduto_ref_idx" ON "PedidoProduto"("ref");
ALTER TABLE "PedidoProduto" ADD CONSTRAINT "PedidoProduto_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PedidoQtd" (
    "id" TEXT NOT NULL,
    "pedidoProdutoId" TEXT NOT NULL,
    "loja" TEXT NOT NULL,
    "grupo" TEXT,
    "tamanhos" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    CONSTRAINT "PedidoQtd_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PedidoQtd_pedidoProdutoId_idx" ON "PedidoQtd"("pedidoProdutoId");
CREATE INDEX "PedidoQtd_loja_idx" ON "PedidoQtd"("loja");
ALTER TABLE "PedidoQtd" ADD CONSTRAINT "PedidoQtd_pedidoProdutoId_fkey" FOREIGN KEY ("pedidoProdutoId") REFERENCES "PedidoProduto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
