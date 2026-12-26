"use client";

import Link from "next/link";
import { startTransition, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Field";
import type { AnswerLink } from "@/lib/staff/form";
import { AnswerLinkText } from "./AnswerLink";
import { useLastWord } from "./useLastWord";

export type ScanAnswer = { ok: boolean; message: string; repeat?: boolean; box?: number; link?: AnswerLink };
type Entry = ScanAnswer & { id: number; code: string };

/** With an action, React keeps an Enter that comes before the page is ready, instead of loading the page again. */
const nothing = () => {};

/** A short low tone, so nobody has to look up while scanning. */
function refuseSound(): void {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    tone.type = "square";
    tone.frequency.value = 170;
    const volume = audio.createGain();
    volume.gain.value = 0.08;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.35);
    tone.onended = () => void audio.close();
  } catch {
    // No sound on this device. The red answer is still there.
  }
}

/**
 * The scan field. A scanner types a code and Enter; the field empties at once and is ready for the next code,
 * also while the last one is still being checked. Codes are handled in the order they were scanned.
 */
export function ScanForm({ scan, label = "Scan a disc code", conditions, autoFocus = true }: {
  scan: (code: string, condition: string) => Promise<ScanAnswer>;
  label?: string;
  /** Radio buttons that go back to the first one after every scan. A tap goes on to the scan field; the arrow keys stay, so every choice can be reached. */
  conditions?: { value: string; label: string }[];
  autoFocus?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const line = useRef<Promise<void>>(Promise.resolve());
  const next = useRef(1);
  const [condition, setCondition] = useState(conditions?.[0]?.value ?? "");
  const [waiting, setWaiting] = useState(0);
  const [log, setLog] = useState<Entry[]>([]);
  const lastWord = useLastWord();
  // React sets focus before the page is ready to listen, so ask once more.
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const field = input.current;
    const code = field?.value.trim();
    if (!field || !code) return;
    field.value = "";
    field.focus();
    const chosen = condition;
    setCondition(conditions?.[0]?.value ?? "");
    setWaiting((n) => n + 1);
    startTransition(async () => {
      const answer: Promise<ScanAnswer> = line.current.then(() => scan(code, chosen)).catch(() => ({ ok: false, message: `${code} was not saved. Check the connection and scan it again.` }));
      line.current = answer.then(() => undefined);
      const result = await answer;
      if (!result.ok) refuseSound();
      lastWord(result);
      setWaiting((n) => n - 1);
      setLog((before) => [{ ...result, id: next.current++, code }, ...before].slice(0, 12));
    });
  };

  const [last, ...earlier] = log;
  return (
    <div className="st-stack">
      <form className="st-stack st-scan" action={nothing} onSubmit={submit}>
        {conditions ? (
          <fieldset className="st-conditions">
            <legend>Condition of the next disc</legend>
            {conditions.map((one) => (
              <Choice key={one.value} type="radio" name="condition" label={one.label} checked={condition === one.value} onChange={() => setCondition(one.value)} onClick={(event) => { if (event.detail > 0) input.current?.focus(); }} />
            ))}
          </fieldset>
        ) : null}
        <div className="st-row">
          <div className="ui-field">
            <label htmlFor={id}>{label}</label>
            <span className="ui-control">
              <input ref={input} id={id} name="code" placeholder="CH-" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="done" maxLength={60} />
            </span>
          </div>
          <Button type="submit">Enter</Button>
        </div>
      </form>
      <div role="status" aria-live="assertive">
        <p className="st-scan-answer" data-tone={waiting ? "wait" : !last ? "wait" : !last.ok ? "bad" : last.repeat ? "repeat" : "good"}>
          {waiting ? `Checking ${waiting === 1 ? "the code" : `${waiting} codes`}...` : last ? <Line entry={last} /> : "Ready to scan."}
        </p>
      </div>
      {earlier.length ? <ol className="st-scan-log" aria-label="Earlier scans">{earlier.map((entry) => <li key={entry.id}><Line entry={entry} /></li>)}</ol> : null}
    </div>
  );
}

function Line({ entry }: { entry: Entry }) {
  return (
    <span>
      {entry.ok ? "" : entry.link ? `${entry.code} not saved: ` : "Not accepted: "}{entry.message}{" "}
      {entry.link ? <AnswerLinkText link={entry.link} /> : null}
      {entry.box ? <Link className="underline" href={`/staff/boxes/${entry.box}`}>Open box {entry.box}</Link> : null}
    </span>
  );
}
