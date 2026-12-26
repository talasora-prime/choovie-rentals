import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmptyState, FormatMark, ButtonLink } from "@/components/ui";
import { getSessionMember } from "@/lib/account/member";
import { discName } from "@/lib/queue/discs";
import { readQueue } from "@/lib/queue/queue";

export const metadata: Metadata = { title: "Movie Queue" };

// The full page (orders, box, drag and drop) follows in lane C's main pull request.
export default async function Page() {
  const member = await getSessionMember();
  if (!member) redirect("/my-account?next=/movie-que");
  const queue = await readQueue(member.id);
  return (
    <div className="ui-wrap py-10">
      <h1 className="ui-h1">Movie Queue</h1>
      {queue.length === 0 ? (
        <EmptyState title="Your queue is empty" action={<ButtonLink look="primary" href="/product-type/movies">Browse movies</ButtonLink>}>
          Add the discs you want to see first.
        </EmptyState>
      ) : (
        <ol className="mt-6 grid gap-3">
          {queue.map((disc) => (
            <li key={disc.discId} className="flex items-center gap-3">
              <FormatMark format={disc.format} /> {discName(disc)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
