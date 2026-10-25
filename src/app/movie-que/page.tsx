import type { Metadata } from "next";
import { db } from "@/db";
import { getSessionMember } from "@/lib/account/member";
import { readMemberPlanStatus } from "@/lib/account/plan-status";
import { findTitle, titles } from "@/lib/catalog";
import { decideQueueAccess } from "@/lib/queue/access";
import { limitsForPlan } from "@/lib/queue/limits";
import { listQueue } from "@/lib/queue/queue";
import Link from "next/link";
import { QueueGate } from "@/components/queue/QueueGate";
import { QueuePage } from "@/components/queue/QueuePage";
import { QueueView } from "@/components/queue/QueueView";
import type { CatalogChoice, QueueRow } from "@/components/queue/types";

export const metadata: Metadata = { title: "Movie Queue" };
export const dynamic = "force-dynamic";

function runtimeLabel(minutes: number | null, fromCatalog?: string) {
  if (fromCatalog) return fromCatalog;
  if (minutes == null) return "";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours <= 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}


function QueueUnavailable({ plan }: { plan: { name: string; discsPerMonth: number; atATime: number; ordersPerMonth: number } }) {
  return (
    <QueuePage>
      <section role="status" aria-label="Queue unavailable" className="grid gap-4 rounded-md border border-line bg-navy p-6">
        <h2 className="text-2xl">{plan.name}</h2>
        <p>Your queue cannot currently load.</p>
        <p className="text-sm text-muted">
          {plan.discsPerMonth} discs / month · {plan.atATime} discs at a time · {plan.ordersPerMonth} orders / month
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/product-type/movies" className="btn w-fit">Browse movies</Link>
          <Link href="/product-type/tv-shows" className="btn-outline w-fit">Browse shows</Link>
          <Link href="/my-account/subscriptions" className="text-sm font-semibold text-gold">Review plan limits</Link>
        </div>
      </section>
    </QueuePage>
  );
}

export default async function Page() {
  const member = await getSessionMember();
  if (!member) return <QueueGate kind="login" />;
  const status = await readMemberPlanStatus(member.id);
  const access = decideQueueAccess(member.id, status?.subscription?.status ?? null, status?.subscription?.plan ?? null);
  if (access.decision !== "ok") return <QueueGate kind="subscribe" />;

  let saved;
  try {
    saved = await listQueue(db(), member.id);
  } catch {
    return <QueueUnavailable plan={access.plan} />;
  }
  const items: QueueRow[] = saved.map((item) => {
    const sample = findTitle(item.slug);
    return {
      discId: item.discId,
      position: item.position,
      slug: item.slug,
      name: sample?.name ?? item.name,
      kind: item.kind,
      year: sample?.year ?? item.year,
      rating: sample?.rating ?? item.rating,
      runtimeLabel: runtimeLabel(item.runtimeMinutes, sample?.runtime),
      format: item.format,
      poster: sample?.poster ?? ["#2a2552", "#0c0828"],
      posterSrc: sample?.posterSrc,
    };
  });
  const catalog: CatalogChoice[] = titles.map((title) => ({
    slug: title.slug,
    name: title.name,
    kind: title.kind,
    year: title.year,
    rating: title.rating,
    runtime: title.runtime,
    formats: title.formats,
    poster: title.poster,
    posterSrc: title.posterSrc,
    synopsis: title.synopsis,
    genres: title.genres,
  }));

  return <QueueView plan={access.plan} limits={limitsForPlan(access.plan)} initialItems={items} catalog={catalog} />;
}
