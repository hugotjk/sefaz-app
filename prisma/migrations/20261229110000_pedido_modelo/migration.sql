ALTER TABLE "Pedido" RENAME COLUMN "fornecedor" TO "modelo";
ALTER INDEX "Pedido_fornecedor_idx" RENAME TO "Pedido_modelo_idx";
ALTER TABLE "PedidoReceita" RENAME COLUMN "fornecedor" TO "modelo";
ALTER INDEX "PedidoReceita_fornecedor_idx" RENAME TO "PedidoReceita_modelo_idx";
