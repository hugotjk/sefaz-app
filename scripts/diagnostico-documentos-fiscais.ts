/**
 * SOMENTE LEITURA. Olha os DocumentosFiscais (NFC-e/NF-e) que o PDV devolve dentro de cada venda
 * (GET /api/public/vendas) numa janela curta: valores de TipoDocumento, modelo (dígitos 21-22 da chave),
 * quantas vendas têm documento e como fica por loja.
 * Uso: npx tsx --env-file=.env scripts/diagnostico-documentos-fiscais.ts [AAAA-MM-DD inicio] [AAAA-MM-DD fim] [paginas]
 */
import { listarVendas } from "../src/lib/pdvapi";

(async () => {
  const ontem = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const inicio = process.argv[2] ?? ontem;
  const fim = process.argv[3] ?? inicio;
  const paginas = Number(process.argv[4] ?? 6);
  const vendas: any[] = [];
  for (let p = 1; p <= paginas; p++) {
    const r = await listarVendas({ inicio, fim, pagina: p, tamanhoPagina: 50 });
    vendas.push(...r.registros);
    if (!r.paginacao?.TemProximaPagina) break;
  }
  console.log(`Janela ${inicio} a ${fim}: ${vendas.length} vendas lidas (${paginas} páginas no máx.)`);
  const comDoc = vendas.filter((v) => Array.isArray(v.DocumentosFiscais) && v.DocumentosFiscais.length);
  console.log(`Vendas com DocumentosFiscais: ${comDoc.length}`);
  const porTipo = new Map<string, number>();
  const porLoja = new Map<number, Set<string>>();
  const amostra: string[] = [];
  for (const v of comDoc) {
    for (const d of v.DocumentosFiscais) {
      const modelo = String(d.Chave ?? "").slice(20, 22);
      const k = `TipoDocumento=${d.TipoDocumento} modeloNaChave=${modelo || "?"}`;
      porTipo.set(k, (porTipo.get(k) ?? 0) + 1);
      if (!porLoja.has(v.LojaId)) porLoja.set(v.LojaId, new Set());
      porLoja.get(v.LojaId)!.add(String(d.Chave));
      if (amostra.length < 8) amostra.push(`loja ${v.LojaId} | venda ${String(v.Id).trim()} | ${v.DataHora} | tipo ${d.TipoDocumento} | nº ${d.Numero} | chave ${d.Chave} | NotaFiscalNumero=${v.NotaFiscalNumero} | total ${v.ValorTotal}`);
    }
  }
  console.log("\n=== TipoDocumento x modelo da chave ===");
  for (const [k, n] of porTipo) console.log(`${k}: ${n}`);
  console.log("\n=== Documentos distintos por loja ===");
  for (const [l, s] of [...porLoja].sort((a, b) => a[0] - b[0])) console.log(`loja ${l}: ${s.size}`);
  console.log("\n=== Amostra ===");
  amostra.forEach((a) => console.log(a));
  const semDoc = vendas.filter((v) => !(Array.isArray(v.DocumentosFiscais) && v.DocumentosFiscais.length) && !v.Inativa);
  console.log(`\nVendas ativas SEM documento fiscal: ${semDoc.length}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
