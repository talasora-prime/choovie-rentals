import { SearchIcon } from "./icons";

/** Jump to a box: scan a disc code, type a box number or scan a tracking number. A plain form, no scripts needed. `large` stands on its own and takes the focus. */
export function FindField({ id, large = false }: { id: string; large?: boolean }) {
  return (
    <form action="/staff/find" role="search" aria-label={large ? "Box, code or tracking number" : "Find a box"} className={large ? "st-find st-find-large" : "st-find"}>
      <label htmlFor={id} className={large ? undefined : "sr-only"}>{large ? "Box number, disc code or tracking number" : "Find a box"}</label>
      <span className="ui-control">
        <SearchIcon />
        <input id={id} name="code" type="search" enterKeyHint="search" placeholder={large ? undefined : "Box, code, tracking"} autoFocus={large} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} required />
      </span>
      {large ? <button type="submit" className="ui-btn ui-btn-primary">Find</button> : null}
    </form>
  );
}
