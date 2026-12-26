import type { DiscFormat } from "./types";

/** How a format is written in an address and in a cookie. */
export const FORMAT_SLUG: Record<DiscFormat, string> = { "4K UHD": "4k", "Blu-Ray": "blu-ray", "Blu-Ray + Blu-Ray 3D": "3d", DVD: "dvd" };
