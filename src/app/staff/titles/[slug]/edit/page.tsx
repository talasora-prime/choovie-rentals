import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { updateTitleAction } from "@/app/staff/_actions/stock";
import { ActionForm } from "@/components/staff/ActionForm";
import { StaffHead } from "@/components/staff/parts";
import "@/components/staff/titles/titles.css";
import { Choice, TextArea, TextField } from "@/components/ui/Field";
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
          <TextField label="Name" name="name" defaultValue={title.name} maxLength={200} required />
          <TextField label="Boutique label" hint="Such as Criterion or Arrow." name="label" defaultValue={title.label ?? ""} maxLength={100} />
          <TextField label="Year" name="year" inputMode="numeric" defaultValue={title.year ?? ""} maxLength={4} />
          <TextField label="Rating" hint="Such as PG-13 or TV-MA." name="rating" defaultValue={title.rating ?? ""} maxLength={20} />
          <TextField label="Runtime in minutes" name="runtimeMinutes" inputMode="numeric" defaultValue={title.runtimeMinutes ?? ""} maxLength={4} />
          <TextField label="Disc release day" name="releaseDate" type="date" defaultValue={title.releaseDate?.toISOString().slice(0, 10) ?? ""} />
          <div className="cat-wide"><Choice label="Coming soon: nobody can rent it yet. Ends by itself on the release day, or when you untick it" name="comingSoon" defaultChecked={title.comingSoon} /></div>
          <TextField label="Director" name="director" defaultValue={title.director ?? ""} maxLength={200} />
          <TextField label="Trailer link" hint="Starts with https://" name="trailerUrl" type="url" defaultValue={title.trailerUrl ?? ""} maxLength={500} />
          <TextArea label="Cast" hint="One name per line." name="cast" defaultValue={title.cast.join("\n")} />
          <TextArea label="Genres" hint="One per line." name="genres" defaultValue={title.genres.join("\n")} />
          <div className="cat-wide"><TextArea label="Synopsis" name="synopsis" rows={7} defaultValue={title.synopsis ?? ""} maxLength={4000} /></div>
        </div>
      </ActionForm>
    </>
  );
}
