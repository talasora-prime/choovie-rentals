/** Jump to a box: scan a disc code, type a box number or scan a tracking number. A plain form, no scripts needed. */
export function FindField() {
  return (
    <form action="/staff/find" role="search" aria-label="Find a box">
      <div className="ui-field">
        <label htmlFor="staff-find">Find a box</label>
        <span className="ui-control">
          <input id="staff-find" name="code" type="search" placeholder="Box, code, tracking" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} required />
        </span>
      </div>
    </form>
  );
}
