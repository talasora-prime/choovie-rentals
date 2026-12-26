import { currentStaff } from "@/lib/staff/access";
import { readOpenWork } from "@/lib/staff/work";

/** The numbers in the staff menu, asked again while somebody works on. Anyone else gets the answer of a page that is not there. */
export async function GET(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!(await currentStaff())) return Response.json({ error: "Not found" }, { status: 404, headers });
  return Response.json(await readOpenWork(), { headers });
}
