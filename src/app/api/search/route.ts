import { suggest } from "@/lib/suggests";

// Live suggestions for the header. Typesense when TYPESENSE_API_KEY is set, otherwise the sample catalog.

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  const parsed = Number(searchParams.get("limit") ?? "5");
  const limit = Number.isFinite(parsed) ? Math.min(20, Math.max(1, Math.floor(parsed))) : 5;
  try {
    return Response.json(await suggest(q, limit));
  } catch {
    return Response.json({ error: "search unavailable" }, { status: 503 });
  }
}
