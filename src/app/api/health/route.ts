// Liveness check for Docker and the reverse proxy: GET /api/health. It never touches the database,
// so a slow query can't make Docker restart a healthy site.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true });
}
