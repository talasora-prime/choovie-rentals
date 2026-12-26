import { listTitles } from "@/lib/catalog/queries";
import { parseCatalogQuery } from "@/lib/catalog/url";

export const dynamic = "force-dynamic";

/** GET /api/search?s=: results while someone types. */
export async function GET(request: Request) {
  const s = new URL(request.url).searchParams.get("s") ?? "";
  if (!s.trim()) return Response.json({ items: [], total: 0 });
  try {
    const { items, total } = await listTitles({ ...parseCatalogQuery("all", { s, orderby: "name" }), pageSize: 8 });
    return Response.json({ items, total });
  } catch {
    return Response.json({ error: "Search did not answer." }, { status: 503 });
  }
}
