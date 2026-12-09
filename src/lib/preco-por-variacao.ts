import { listarPrecos, PdvHttpError, type PrecoPdv } from "@/lib/pdvapi";

const ESPERAS_RETRY_MS = [3000, 10000, 25000];
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A API de preços do PDV devolve 500/503 de forma intermitente: tenta de novo com espera. */
async function listarPrecosComRetry(tabelaId: number, pagina: number) {
  for (let t = 0; ; t++) {
    try {
      return await listarPrecos(tabelaId, { pagina, tamanhoPagina: 50 });
    } catch (err) {
      const transitorio = err instanceof PdvHttpError ? err.status >= 500 : true;
      if (!transitorio || t >= ESPERAS_RETRY_MS.length) throw err;
      await dormir(ESPERAS_RETRY_MS[t]);
    }
  }
}

/**
 * Busca o preço de variações específicas na tabela de preços do PDV SEM varrer tudo.
 * A tabela vem ordenada pelo VariacaoId como TEXTO (confirmado em 05/11/2026 com o
 * diagnóstico-preco-ordem), então achamos a página de cada id por busca binária
 * (~14 chamadas) e reaproveitamos as páginas já lidas (as variações de um mesmo
 * produto ficam juntas).
 *
 * `ids` deve vir ORDENADO como texto (a função ordena de qualquer jeito).
 */
export async function precosPorVariacao(
  tabelaId: number,
  ids: string[],
  totalPaginas: number,
  // Cache de páginas OPCIONAL, compartilhado entre chamadas: as páginas do "meio" da tabela são
  // visitadas por TODA busca binária, então reaproveitá-las entre lotes corta bem as consultas ao PDV.
  // Quem passa o cache é responsável por descartá-lo de tempos em tempos (preço envelhece).
  cacheCompartilhado?: Map<number, PrecoPdv[]>
): Promise<{ precos: Map<string, { preco: number; promo: number }>; chamadas: number }> {
  const alvos = [...new Set(ids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const cache = cacheCompartilhado ?? new Map<number, PrecoPdv[]>();
  const precos = new Map<string, { preco: number; promo: number }>();
  const guarda = (alvo: string, r: PrecoPdv) =>
    precos.set(alvo, { preco: Number(r.PrecoOriginal ?? 0), promo: Number(r.PrecoPromocional ?? 0) });
  let chamadas = 0;

  const pagina = async (n: number): Promise<PrecoPdv[]> => {
    const c = cache.get(n);
    if (c) return c;
    chamadas++;
    const { registros } = await listarPrecosComRetry(tabelaId, n);
    cache.set(n, registros);
    return registros;
  };
  const id = (r: PrecoPdv) => String(r.VariacaoId);

  let lo = 1; // os alvos estão em ordem crescente: o próximo nunca fica antes da página anterior
  for (const alvo of alvos) {
    // 1) alguma página já lida cobre este id?
    let resolvido = false;
    for (const [n, regs] of cache) {
      if (!regs.length) continue;
      if (alvo >= id(regs[0]) && alvo <= id(regs[regs.length - 1])) {
        const hit = regs.find((r) => id(r) === alvo);
        if (hit) guarda(alvo, hit);
        lo = Math.max(lo, n);
        resolvido = true;
        break;
      }
    }
    if (resolvido) continue;

    // 2) busca binária entre `lo` e a última página
    let l = lo;
    let h = totalPaginas;
    while (l <= h) {
      const mid = Math.floor((l + h) / 2);
      const regs = await pagina(mid);
      if (!regs.length) {
        h = mid - 1; // a API pode devolver vazio/404 na última página
        continue;
      }
      if (alvo < id(regs[0])) h = mid - 1;
      else if (alvo > id(regs[regs.length - 1])) l = mid + 1;
      else {
        const hit = regs.find((r) => id(r) === alvo);
        if (hit) guarda(alvo, hit);
        lo = Math.max(lo, mid);
        break;
      }
    }
  }
  return { precos, chamadas };
}
