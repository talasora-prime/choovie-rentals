// The format a member chose last, in a cookie of this browser. Only a format name, so it says nothing about a person.
import { FORMAT_SLUG } from "@/lib/catalog/format-slug";
import { FORMATS, type DiscFormat } from "@/lib/catalog/types";

export const FORMAT_COOKIE = "choovie-format";

export const formatFromCookie = (value: string | undefined): DiscFormat | null => FORMATS.find((format) => FORMAT_SLUG[format] === value) ?? null;
