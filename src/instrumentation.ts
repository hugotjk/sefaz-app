/**
 * Diagnóstico do servidor (Render free, 512 MB): a cada 60 s escreve no log uma linha com
 * memória e "atraso do event loop", e registra quedas/erros que o Node engoliria em silêncio.
 * Só escreve no log; não muda nenhum comportamento do app.
 * Procure no Render > Logs por "[diag]".
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const mb = (n: number) => Math.round(n / 1048576);
  let esperado = Date.now() + 1000;
  let atrasoMax = 0;

  // Mede o quanto o event loop atrasa (se passar de alguns segundos, o app "trava").
  setInterval(() => {
    atrasoMax = Math.max(atrasoMax, Date.now() - esperado);
    esperado = Date.now() + 1000;
  }, 1000).unref();

  setInterval(() => {
    const m = process.memoryUsage();
    console.log(`[diag] rss=${mb(m.rss)}MB heap=${mb(m.heapUsed)}/${mb(m.heapTotal)}MB ext=${mb(m.external)}MB atraso_loop_max=${atrasoMax}ms up=${Math.round(process.uptime() / 60)}min`);
    atrasoMax = 0;
  }, 60_000).unref();

  process.on("uncaughtException", (e) => console.error("[diag] uncaughtException:", e));
  process.on("unhandledRejection", (e) => console.error("[diag] unhandledRejection:", e));
  process.on("SIGTERM", () => console.log(`[diag] SIGTERM recebido (o Render está encerrando este processo) up=${Math.round(process.uptime() / 60)}min`));
  console.log(`[diag] instrumentação ativa, pid=${process.pid}`);
}
