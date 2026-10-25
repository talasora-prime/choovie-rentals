import type { Metadata } from "next";
import { db } from "@/db";
import { getSessionMember } from "@/lib/account/member";
import { readMemberPlanStatus } from "@/lib/account/plan-status";
import { findTitle, titles } from "@/lib/catalog";
import { decideQueueAccess } from "@/lib/queue/access";
import { limitsForPlan } from "@/lib/queue/limits";
import { listQueue } from "@/lib/queue/queue";
import { QueueGate } from "@/components/queue/QueueGate";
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

export default async function Page() {
  const member = await getSessionMember();
  if (!member) return <QueueGate kind="login" />;
  const status = await readMemberPlanStatus(member.id);
  const access = decideQueueAccess(member.id, status.subscription?.status ?? null, status.subscription?.plan ?? null);
  if (access.decision !== "ok") return <QueueGate kind="subscribe" />;

  const saved = await listQueue(db(), member.id);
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
