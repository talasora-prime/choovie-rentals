"use client";

import { useState } from "react";
import { Choice } from "@/components/ui/Choice";
import { FormatMark } from "@/components/ui/FormatMark";
import { isDiscFormat, type CatalogFacets, type CatalogQuery } from "@/lib/catalog/types";
import { GROUPS, isChosen, paramValue, toggle, valuesOf } from "./state";

type Props = { facets: CatalogFacets; query: CatalogQuery; onChange: (next: CatalogQuery) => void };
const FIRST = 7;

export function Filters({ facets, query, onChange }: Props) {
  return (
    <div className="cat-filters">
      {query.section === "coming-soon" ? null : <Choice label="In stock now" name="stock" value="1" form="catalog" checked={query.availableOnly} onChange={() => onChange({ ...query, availableOnly: !query.availableOnly, page: 1 })} />}
      {GROUPS.map((group) => <FilterGroup key={group.key} group={group} facets={facets} query={query} onChange={onChange} />)}
    </div>
  );
}

function FilterGroup({ group, facets, query, onChange }: Props & { group: (typeof GROUPS)[number] }) {
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const values = valuesOf(facets, query, group.key);
  if (!values.length) return null;
  const long = values.length > FIRST + 2;
  const word = find.trim().toLowerCase();
  const visible = (label: string, value: string, index: number) => (word ? label.toLowerCase().includes(word) : all || !long || index < FIRST || isChosen(query, group.key, value));
  const none = word && !values.some((item) => item.label.toLowerCase().includes(word));
  return (
    <fieldset>
      <legend>{group.title}</legend>
      {long && group.find ? <input type="search" className="cat-find" placeholder={group.find} aria-label={group.find} value={find} onChange={(event) => setFind(event.target.value)} /> : null}
      {values.map((item, index) => (
        <div key={item.value} className={visible(item.label, item.value, index) ? undefined : "cat-more"}>
          <Choice
            label={group.key === "formats" && isDiscFormat(item.value) ? <FormatMark format={item.value} label /> : item.label}
            note={item.count}
            name={group.param}
            value={paramValue(group.key, item.value)}
            form="catalog"
            checked={isChosen(query, group.key, item.value)}
            onChange={() => onChange(toggle(query, group.key, item.value))}
          />
        </div>
      ))}
      {none ? <p className="ui-hint">Nothing called “{find.trim()}”.</p> : null}
      {long && !word ? <button type="button" className="cat-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${values.length}`}</button> : null}
    </fieldset>
  );
}
