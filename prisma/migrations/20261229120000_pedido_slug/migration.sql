ALTER TABLE "Pedido" ADD COLUMN "slug" TEXT;

WITH base AS (
  SELECT id, "createdAt",
         trim(both '-' from regexp_replace(translate(lower(nome), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), '[^a-z0-9]+', '-', 'g')) AS s
    FROM "Pedido"
), nomes AS (
  SELECT id, "createdAt", CASE WHEN s = '' THEN 'pedido' ELSE s END AS s FROM base
), num AS (
  SELECT id, s, row_number() OVER (PARTITION BY s ORDER BY "createdAt") AS n FROM nomes
)
UPDATE "Pedido" p SET "slug" = CASE WHEN num.n = 1 THEN num.s ELSE num.s || '-' || num.n END
  FROM num WHERE p.id = num.id;

CREATE UNIQUE INDEX "Pedido_slug_key" ON "Pedido"("slug");
