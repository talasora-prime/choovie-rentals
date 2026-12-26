import { allowSearch } from "@/lib/auth/limits";
import { searchTitles } from "@/lib/catalog/queries";

// Live search: GET /api/search?s=words&limit=8 answers { items: TitleCard[], total }.
export const dynamic = "force-dynamic";

// The same for everyone. Short, because the cards show stock.
const SHARED = { "Cache-Control": "public, max-age=10, s-maxage=15, stale-while-revalidate=30" };

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const wanted = Number.parseInt(searchParams.get("limit") ?? "", 10);
  const limit = Number.isFinite(wanted) ? Math.min(20, Math.max(1, wanted)) : 8;
  // Search also works while the counting does not.
  const tries = await allowSearch(request.headers).catch(() => null);
  if (tries && !tries.allowed) {
    return Response.json({ error: "Too many searches. Wait a minute, then try again." }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(tries.retryAfterSeconds) } });
  }
  try {
    return Response.json(await searchTitles((searchParams.get("s") ?? "").slice(0, 100), limit), { headers: SHARED });
  } catch (error) {
    console.error("Search failed:", error instanceof Error ? error.message : "unknown reason");
    return Response.json({ error: "Search is not available right now." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
