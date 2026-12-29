import { Choice, TextArea, TextField } from "@/components/ui/Field";
import type { TitleStock } from "@/lib/staff/stock";

// The facts of a title, for a new one and for changing one. Both parts go inside .cat-form.

export function TitleNames({ title }: { title?: TitleStock }) {
  return (
    <>
      <TextField label="Name" name="name" defaultValue={title?.name} maxLength={200} required />
      <TextField label="Year" name="year" inputMode="numeric" defaultValue={title?.year ?? ""} maxLength={4} />
      <TextField label="Boutique label" hint="Such as Criterion or Arrow." name="label" defaultValue={title?.label ?? ""} maxLength={100} />
    </>
  );
}

export function TitleFacts({ title }: { title?: TitleStock }) {
  return (
    <>
      <TextField label="Rating" hint="Such as PG-13 or TV-MA." name="rating" defaultValue={title?.rating ?? ""} maxLength={20} />
      <TextField label="Runtime in minutes" name="runtimeMinutes" inputMode="numeric" defaultValue={title?.runtimeMinutes ?? ""} maxLength={4} />
      <TextField label="Disc release day" name="releaseDate" type="date" defaultValue={title?.releaseDate?.toISOString().slice(0, 10) ?? ""} />
      <div className="cat-wide"><Choice label="Coming soon: nobody can rent it yet. Ends by itself on the release day, or when you untick it" name="comingSoon" defaultChecked={title?.comingSoon} /></div>
      <div className="cat-wide cat-form">
        <TextField label="Director" name="director" defaultValue={title?.director ?? ""} maxLength={200} />
        <TextField label="Trailer link" hint="Starts with https://" name="trailerUrl" type="url" defaultValue={title?.trailerUrl ?? ""} maxLength={500} />
      </div>
      <div className="cat-wide cat-form">
        <TextArea label="Cast" hint="One name per line." name="cast" defaultValue={title?.cast.join("\n")} />
        <TextArea label="Genres" hint="One per line." name="genres" defaultValue={title?.genres.join("\n")} />
      </div>
      <div className="cat-wide"><TextArea label="Synopsis" name="synopsis" rows={7} defaultValue={title?.synopsis ?? ""} maxLength={4000} /></div>
    </>
  );
}
