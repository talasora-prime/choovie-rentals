"use server";

import { clearCatalogCache } from "@/lib/catalog/cache";
import { refreshPage } from "@/lib/staff/access";
import { cents, checked, list, text, wholeOrNull, type FormAnswer, type UndoAnswer } from "@/lib/staff/form";
import { staffAction } from "@/lib/staff/guard";
import { addCopies, addFormat, moveCopy, updateDisc, updateTitle } from "@/lib/staff/stock";
import { confirmDisc, setTitleHidden, undoAddCopies, undoCopyMove } from "@/lib/staff/titles";

/** The page is sent again also after a "no": the reason is often that someone else changed it. Visitors see new stock at once, too. */
function shown(result: { ok: boolean; message: string }): NonNullable<FormAnswer> {
  clearCatalogCache();
  refreshPage();
  return { ok: result.ok, message: result.message };
}

export async function updateTitleAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const facts = {
    name: text(form, "name"), year: wholeOrNull(form, "year"), rating: text(form, "rating"), runtimeMinutes: wholeOrNull(form, "runtimeMinutes"), director: text(form, "director"),
    cast: list(form, "cast"), genres: list(form, "genres"), label: text(form, "label"), synopsis: text(form, "synopsis"), trailerUrl: text(form, "trailerUrl"),
    releaseDate: text(form, "releaseDate") || null, comingSoon: checked(form, "comingSoon"),
  };
  const result = await updateTitle(staff, text(form, "titleId"), facts, text(form, "seen"));
  // Not refreshed after a "no": that would hand the form the newer version and let the next click overwrite it unseen.
  return result.ok ? shown(result) : { ok: false, message: result.message };
}

export async function hideTitleAction(_: UndoAnswer, form: FormData): Promise<UndoAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const titleId = text(form, "titleId");
  const hidden = text(form, "hidden") === "yes";
  const result = await setTitleHidden(staff, { titleId, hidden });
  return { ...shown(result), ...(result.ok && !result.repeat ? { undo: { titleId, hidden: hidden ? "no" : "yes" } } : {}) };
}

export async function addFormatAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await addFormat(staff, { titleId: text(form, "titleId"), format: text(form, "format"), replacementCents: cents(text(form, "cost")) }));
}

export async function updateDiscAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const result = await updateDisc(staff, { discId: text(form, "discId"), replacementCents: cents(text(form, "cost")), features: list(form, "features"), seen: text(form, "seen") });
  return result.ok ? shown(result) : { ok: false, message: result.message };
}

export async function confirmDiscAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await confirmDisc(staff, text(form, "discId")));
}

export async function addCopiesAction(_: UndoAnswer, form: FormData): Promise<UndoAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const discId = text(form, "discId");
  const result = await addCopies(staff, { discId, count: wholeOrNull(form, "count") ?? 0 });
  if (!result.ok) return shown(result);
  const codes = result.codes.join(",");
  const href = `/staff/titles/${encodeURIComponent(text(form, "slug"))}/labels?only=${codes}`;
  return { ...shown(result), link: { href, label: "Print these labels" }, undo: { discId, codes } };
}

export async function undoAddCopiesAction(_: UndoAnswer, form: FormData): Promise<UndoAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await undoAddCopies(staff, { discId: text(form, "discId"), codes: list(form, "codes") }));
}

export async function moveCopyAction(_: UndoAnswer, form: FormData): Promise<UndoAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  const note = text(form, "note");
  if (!note) return { ok: false, message: "Write a short reason, such as \"cracked at the center\"." };
  const result = await moveCopy(staff, { copyId: text(form, "copyId"), from: text(form, "from"), to: text(form, "to"), note });
  return { ...shown(result), ...(result.ok && result.undo ? { undo: result.undo } : {}) };
}

export async function undoCopyAction(_: UndoAnswer, form: FormData): Promise<UndoAnswer> {
  const { staff, ended } = await staffAction();
  if (ended) return ended;
  return shown(await undoCopyMove(staff, { copyId: text(form, "copyId"), stamp: text(form, "stamp") }));
}
