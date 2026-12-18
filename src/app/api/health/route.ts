// Verificação leve para o Render (Health Check Path) e monitores externos: não usa banco.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true, up: Math.round(process.uptime()) });
}
