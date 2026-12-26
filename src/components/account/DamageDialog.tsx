"use client";

import { useState } from "react";
import { Button, Dialog, TextArea, useToast } from "@/components/ui";
import { FORMAT_LABEL, type DiscFormat } from "@/lib/catalog/types";
import { FormMessage, SubmitButton } from "./fields";
import type { FormAction } from "./form-state";
import { useForm } from "./useForm";

export type ReportableDisc = { lineId: string; name: string; format: DiscFormat };

/** Tell us about a disc that arrived damaged. Reporting first is what makes it free. */
export function DamageDialog({ discs, action }: { discs: ReportableDisc[]; action: FormAction }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>Report a damaged disc</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Report a damaged disc">
        <DamageForm discs={discs} action={action} onClose={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function DamageForm({ discs, action, onClose }: { discs: ReportableDisc[]; action: FormAction; onClose: () => void }) {
  const toast = useToast();
  const { form, state, busy, errorOf } = useForm(action, () => {
    onClose();
    toast({ text: "Damage reported. A replacement comes in your next box, free." });
  });
  const error = errorOf("lineId");
  return (
    <form {...form} className="acc-form acc-damage">
      <FormMessage state={state} />
      <p className="acc-prose">A replacement comes in your next box, free. Send the damaged disc back with the others.</p>
      <fieldset className="acc-choices" aria-describedby={error ? "damage-disc-error" : undefined}>
        <legend>Which disc?</legend>
        {error ? <p id="damage-disc-error" role="alert" className="ui-error">{error}</p> : null}
        {discs.map((disc, index) => (
          <label key={disc.lineId} className="ui-choice">
            <input type="radio" name="lineId" value={disc.lineId} aria-invalid={error && index === 0 ? true : undefined} />
            <span>{disc.name}</span>
            <span className="ui-choice-note">{FORMAT_LABEL[disc.format]}</span>
          </label>
        ))}
      </fieldset>
      <TextArea label="What is wrong? (optional)" name="note" maxLength={500} rows={3} error={errorOf("note")} />
      <div className="acc-buttons">
        <SubmitButton busy={busy}>Report damage</SubmitButton>
        <Button look="quiet" onClick={onClose}>Not now</Button>
      </div>
    </form>
  );
}
