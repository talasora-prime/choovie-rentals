import { FORMAT_LABEL, FORMAT_MARK, type DiscFormat } from "@/lib/catalog/types";

export const formatTone: Record<DiscFormat, string> = { "4K UHD": "k4", "Blu-Ray": "bd", "Blu-Ray + Blu-Ray 3D": "b3", DVD: "dvd" };

/** The small mark at the top of a disc spine: 4K, BD, 3D or DVD. */
export function FormatMark({ format, label = false }: { format: DiscFormat; label?: boolean }) {
  return (
    <span className="ui-format">
      <span className={`ui-mark ui-mark-${formatTone[format]}`} aria-hidden="true">
        {FORMAT_MARK[format]}
      </span>
      <span className={label ? undefined : "sr-only"}>{FORMAT_LABEL[format]}</span>
    </span>
  );
}
