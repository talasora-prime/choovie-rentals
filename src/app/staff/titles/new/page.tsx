import type { Metadata } from "next";
import { addTitleAction } from "@/app/staff/_actions/stock";
import { ActionForm } from "@/components/staff/ActionForm";
import { StaffHead } from "@/components/staff/parts";
import { TitleFacts, TitleNames } from "@/components/staff/titles/TitleFields";
import "@/components/staff/titles/titles.css";
import { Choice, SelectField, TextField } from "@/components/ui/Field";
import { FORMAT_LABEL, FORMATS } from "@/lib/catalog/types";
import { requireStaff } from "@/lib/staff/access";
import { MOST_NEW_COPIES } from "@/lib/staff/stock";

export const metadata: Metadata = { title: "Add a title" };

export default async function NewTitlePage() {
  await requireStaff();
  return (
    <>
      <StaffHead title="Add a title" trail={[{ href: "/staff/titles", label: "Titles and stock" }]}>
        Only the name, the format and its replacement cost are needed now. The poster comes next: the shop shows a title once it has one.
      </StaffHead>
      <ActionForm action={addTitleAction} button="Add title" look="primary" clear={false}>
        <div className="cat-new">
          <fieldset className="cat-group">
            <legend>What is it?</legend>
            <div className="cat-kinds">
              <Choice type="radio" name="kind" value="movie" label="Movie" defaultChecked />
              <Choice type="radio" name="kind" value="show" label="One disc of a TV season" />
            </div>
            <div className="cat-form cat-tv">
              <TextField label="Season" name="seasonNumber" inputMode="numeric" maxLength={2} />
              <TextField label="Disc" name="discNumber" inputMode="numeric" maxLength={2} />
              <TextField label="Episodes on this disc" hint="Such as 1-4." name="episodes" maxLength={100} />
            </div>
            <div className="cat-form cat-names"><TitleNames /></div>
          </fieldset>
          <fieldset className="cat-group">
            <legend>On the shelf</legend>
            <div className="cat-form">
              <SelectField label="Format" hint="More formats can follow later." name="format">{FORMATS.map((format) => <option key={format} value={format}>{FORMAT_LABEL[format]}</option>)}</SelectField>
              <TextField label="Replacement cost" hint="What a new disc costs you today." name="cost" inputMode="decimal" placeholder="$24.99" required />
              <TextField label="Copies you have" hint="Each one gets its own code." name="count" type="number" inputMode="numeric" min={0} max={MOST_NEW_COPIES} defaultValue={1} required />
            </div>
          </fieldset>
          <fieldset className="cat-group">
            <legend>Facts members see</legend>
            <div className="cat-form"><TitleFacts /></div>
          </fieldset>
        </div>
      </ActionForm>
    </>
  );
}
