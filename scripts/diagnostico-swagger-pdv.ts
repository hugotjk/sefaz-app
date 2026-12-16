/**
 * SOMENTE LEITURA. Baixa o Swagger da API do PDV e lista os endpoints que citam os termos buscados
 * (padrão: TipoDocumento, Chave, NFCe, Fiscal) — pra achar onde estão as NFC-e (modelo 65) emitidas pelas lojas.
 * Uso: npx tsx --env-file=.env scripts/diagnostico-swagger-pdv.ts [termo1 termo2 ...]
 */
const BASE = process.env.PDVAPI_BASE_URL;
if (!BASE) throw new Error("PDVAPI_BASE_URL não configurado no .env");
const termos = (process.argv.slice(2).length ? process.argv.slice(2) : ["TipoDocumento", "Chave", "NFCe", "Fiscal", "Nota"]).map((t) => t.toLowerCase());

async function baixar(): Promise<any> {
  const candidatos = ["/swagger/v1/swagger.json", "/swagger/docs/v1", "/swagger.json", "/pdvapi/swagger/v1/swagger.json"];
  const raiz = BASE!.replace(/\/pdvapi\/?$/, "");
  for (const base of [BASE!, raiz]) {
    for (const c of candidatos) {
      try {
        const r = await fetch(base.replace(/\/$/, "") + c);
        if (r.ok) { console.log("Swagger em:", base + c); return await r.json(); }
      } catch { /* tenta o próximo */ }
    }
  }
  throw new Error("Não achei o swagger.json (tentei " + candidatos.join(", ") + "). Abra o Swagger no navegador, clique no link do JSON e me diga a URL.");
}

(async () => {
  const sw = await baixar();
  const defs = sw.definitions ?? sw.components?.schemas ?? {};
  const modelosComTermo = new Set<string>();
  for (const [nome, d] of Object.entries<any>(defs)) {
    const props = Object.keys(d?.properties ?? {}).join(" ").toLowerCase();
    if (termos.some((t) => nome.toLowerCase().includes(t) || props.includes(t))) modelosComTermo.add(nome);
  }
  console.log("\n=== Modelos que citam os termos ===");
  for (const m of modelosComTermo) console.log(`- ${m}: ${Object.keys(defs[m].properties ?? {}).join(", ")}`);
  console.log("\n=== Endpoints ===");
  for (const [path, ops] of Object.entries<any>(sw.paths ?? {})) {
    for (const [metodo, op] of Object.entries<any>(ops)) {
      const texto = JSON.stringify(op).toLowerCase() + path.toLowerCase();
      const cita = [...modelosComTermo].some((m) => texto.includes(m.toLowerCase())) || termos.some((t) => path.toLowerCase().includes(t));
      if (!cita) continue;
      const params = (op.parameters ?? []).map((p: any) => `${p.name}${p.required ? "*" : ""}(${p.in})`).join(", ");
      console.log(`${metodo.toUpperCase()} ${path}  [${params}]  ${op.summary ?? ""}`);
    }
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
