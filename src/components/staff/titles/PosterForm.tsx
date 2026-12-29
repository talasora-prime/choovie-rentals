"use client";

import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { FormAnswer } from "@/lib/staff/form";

type Action = (state: FormAnswer, form: FormData) => Promise<FormAnswer>;

/** The widest poster the shop shows is 780. A bit more keeps it sharp after the cut to 2:3. */
const WIDTH = 1000;

/** The picture made small enough to send, by the browser itself. Scans and phone photos are often 10 MB. */
async function smaller(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, WIDTH / picture.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  if (!blob) throw new Error("The browser made no picture.");
  return blob;
}

export function PosterForm({ action, titleId, has }: { action: Action; titleId: string; /** There is a poster already. */ has: boolean }) {
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [answer, run, busy] = useActionState<FormAnswer, File>(async (before, file) => {
    const form = new FormData();
    form.set("titleId", titleId);
    try {
      form.set("picture", await smaller(file), "poster.jpg");
    } catch {
      return { ok: false, message: "This file is not a picture your browser can read. Use a JPG, PNG or WebP picture." };
    }
    const next = await action(before, form);
    if (next?.ok && input.current) input.current.value = "";
    return next;
  }, null);
  return (
    <form
      className="st-stack cat-poster"
      action={() => {
        const file = input.current?.files?.[0];
        if (!file) return setReading(true);
        setReading(false);
        run(file);
      }}
    >
      <div className="ui-field">
        <label htmlFor="poster-file">{has ? "New poster" : "Poster"}</label>
        <p id="poster-hint" className="ui-hint">JPG, PNG or WebP, standing upright, 780 pixels wide or more.</p>
        <input ref={input} id="poster-file" type="file" accept="image/jpeg,image/png,image/webp,image/avif" aria-describedby="poster-hint" />
      </div>
      <div><Button type="submit" size="sm" look={has ? "secondary" : "primary"} busy={busy}>{has ? "Change the poster" : "Add the poster"}</Button></div>
      <div role="status">
        {reading ? <p className="st-answer" data-ok={false}>Choose a picture first.</p> : answer && !busy ? <p className="st-answer" data-ok={answer.ok}>{answer.message}</p> : null}
      </div>
    </form>
  );
}
