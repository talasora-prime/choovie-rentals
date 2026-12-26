import { FORMAT_MARK, type DiscFormat } from "@/lib/catalog/types";
import { formatTone } from "./FormatMark";

/** The side of a disc case: format on top, title running down, in a colour taken from the poster. */
export function Spine({ name, format, color }: { name: string; format: DiscFormat; color: string | null }) {
  return (
    <span className="ui-spine" style={{ backgroundColor: color ?? undefined }}>
      <span className={`ui-spine-mark ui-mark-${formatTone[format]}`}>{FORMAT_MARK[format]}</span>{" "}
      <span className="ui-spine-name">{name}</span>
    </span>
  );
}
