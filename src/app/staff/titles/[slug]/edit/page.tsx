import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { updateTitleAction } from "@/app/staff/_actions/stock";
import { ActionForm } from "@/components/staff/ActionForm";
import { StaffHead } from "@/components/staff/parts";
import { TitleFacts, TitleNames } from "@/components/staff/titles/TitleFields";
import "@/components/staff/titles/titles.css";
import { requireStaff } from "@/lib/staff/access";
import { readTitle } from "@/lib/staff/stock";

export const metadata: Metadata = { title: "Edit a title" };

export default async function EditTitlePage({ params }: { params: Promise<{ slug: string }> }) {
  await requireStaff();
  const title = await readTitle((await params).slug);
  if (!title) notFound();
  return (
    <>
      <StaffHead title="Edit facts" trail={[{ href: "/staff/titles", label: "Titles and stock" }, { href: `/staff/titles/${title.slug}`, label: title.name }]}>Members see these on the title page. Sound, picture and replacement cost belong to each format: change them on the page before.</StaffHead>
      <ActionForm action={updateTitleAction} values={{ titleId: title.id, seen: title.updatedAt.toISOString() }} button="Save" look="primary" clear={false}>
        <div className="cat-form">
          <TitleNames title={title} />
          <TitleFacts title={title} />
        </div>
      </ActionForm>
    </>
  );
}
