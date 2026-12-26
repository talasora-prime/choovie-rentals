"use server";

import { refreshPage, staffInAction } from "@/lib/staff/access";
import { cents, checked, list, text, wholeOrNull, type FormAnswer } from "@/lib/staff/form";
import { addCopies, addFormat, moveCopy, updateDisc, updateTitle } from "@/lib/staff/stock";

function shown(result: { ok: boolean; message: string }): FormAnswer {
  if (result.ok) refreshPage();
  return { ok: result.ok, message: result.message };
}

export async function updateTitleAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(
    await updateTitle(staff, text(form, "titleId"), {
      name: text(form, "name"), year: wholeOrNull(form, "year"), rating: text(form, "rating"), runtimeMinutes: wholeOrNull(form, "runtimeMinutes"), director: text(form, "director"),
      cast: list(form, "cast"), genres: list(form, "genres"), label: text(form, "label"), synopsis: text(form, "synopsis"), trailerUrl: text(form, "trailerUrl"),
      releaseDate: text(form, "releaseDate") || null, comingSoon: checked(form, "comingSoon"), hidden: checked(form, "hidden"),
    }),
  );
}

export async function addFormatAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(await addFormat(staff, { titleId: text(form, "titleId"), format: text(form, "format"), replacementCents: cents(text(form, "cost")) }));
}

export async function updateDiscAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(await updateDisc(staff, { discId: text(form, "discId"), replacementCents: cents(text(form, "cost")), features: list(form, "features") }));
}

export async function addCopiesAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  const result = await addCopies(staff, { discId: text(form, "discId"), count: wholeOrNull(form, "count") ?? 0 });
  if (!result.ok) return { ok: false, message: result.message };
  refreshPage();
  const href = `/staff/titles/${encodeURIComponent(text(form, "slug"))}/codes?only=${result.codes.join(",")}`;
  return { ok: true, message: result.message, link: { href, label: "Print these codes" } };
}

export async function moveCopyAction(_: FormAnswer, form: FormData): Promise<FormAnswer> {
  const { staff, ended } = await staffInAction();
  if (ended) return ended;
  return shown(await moveCopy(staff, { copyId: text(form, "copyId"), to: text(form, "to"), note: text(form, "note") }));
}
