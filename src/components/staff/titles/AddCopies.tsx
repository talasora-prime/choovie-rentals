"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import type { UndoAnswer } from "@/lib/staff/form";
import { QuickAction } from "./StaffAction";

type Action = (state: UndoAnswer, form: FormData) => Promise<UndoAnswer>;

/** The new codes stay in view until the next click, because their labels must be printed before anything else. */
export function AddCopies({ action, undoAction, most, discId, slug }: { action: Action; undoAction: Action; most: number; discId: string; slug: string }) {
  const [answer, run, busy] = useActionState(action, null);
  return (
    <div className="st-stack">
      <form action={run} className="st-row cat-add">
        <input type="hidden" name="discId" value={discId} />
        <input type="hidden" name="slug" value={slug} />
        <TextField label="New copies" name="count" type="number" inputMode="numeric" min={1} max={most} defaultValue={1} required />
        <Button type="submit" size="sm" busy={busy}>Add copies</Button>
      </form>
      <div role="status">
        {answer && !busy ? (
          <div className="cat-added">
            <p className="st-answer" data-ok={answer.ok}>{answer.message}</p>
            {answer.undo ? <p className="st-code cat-codes">{answer.undo.codes?.split(",").join("  ")}</p> : null}
            <div className="st-row">
              {answer.link ? <Link className="st-link" href={answer.link.href}>{answer.link.label}</Link> : null}
              {answer.undo ? <QuickAction key={answer.undo.codes} action={undoAction} values={answer.undo} button="Undo, these were a mistake" look="quiet" /> : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
