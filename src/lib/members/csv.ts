/** Rows of a CSV file (RFC 4180): quoted fields may hold commas, line ends and doubled quotes. The first row names the columns. */
export function readCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let at = 0; at < source.length; at += 1) {
    const letter = source[at]!;
    if (quoted) {
      if (letter !== '"') field += letter;
      else if (source[at + 1] === '"') { field += '"'; at += 1; }
      else quoted = false;
    } else if (letter === '"' && field === "") quoted = true;
    else if (letter === ",") { row.push(field); field = ""; }
    else if (letter === "\n") { rows.push([...row, field]); row = []; field = ""; }
    else field += letter;
  }
  if (quoted) throw new Error("The file ends inside a quoted field. Is it whole?");
  if (field || row.length) rows.push([...row, field]);
  const [head, ...body] = rows;
  const names = (head ?? []).map((name) => name.trim().toLowerCase());
  const filled = body.filter((cells) => cells.some((cell) => cell.trim()));
  const uneven = filled.findIndex((cells) => cells.length !== names.length);
  if (uneven >= 0) throw new Error(`Member ${uneven + 1} has ${filled[uneven]!.length} fields, the first line has ${names.length}.`);
  return filled.map((cells) => Object.fromEntries(names.map((name, index) => [name, cells[index]!.trim()])));
}
