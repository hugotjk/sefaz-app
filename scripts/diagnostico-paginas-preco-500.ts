/**
 * Diagnóstico SOMENTE LEITURA (8 a 10 chamadas): quais páginas da tabela de preços
 * do PDV respondem e quais dão HTTP 500? Uma tentativa por página, sem retry.
 *
 * Uso: npx tsx --env-file=.env scripts\diagnostico-paginas-preco-500.ts
 */
import { listarPrecos, PdvHttpError } from "../src/lib/pdvapi";

const TABELA = 3;
const PAGINAS = [1, 100, 1000, 3000, 5000, 7600, 10000, 12000, 15000, 15203];

async function main() {
  for (const p of PAGINAS) {
    const t0 = Date.now();
    try {
      const { registros } = await listarPrecos(TABELA, { pagina: p, tamanhoPagina: 50 });
      console.log(`página ${p}: OK, ${registros.length} registros, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (e) {
      const st = e instanceof PdvHttpError ? e.status : "erro";
      console.log(`página ${p}: FALHOU (${st}) em ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
  }
}

main();
