// Adds missing optional Coming Soon fields to the existing titles collection.
// Dry-run unless TYPESENSE_FIELD_UPGRADE=apply. Never drops fields or documents.
// Do not point this at a shared or staging collection unless that application was reviewed.
//
// Rollback, after a reviewed apply, is a separate collection update that drops only the
// fields this run added. Dropping a field removes that field's values and keeps every
// other field on the documents. This script does not send a drop.
import { planTitleFieldUpgrade, search, titlesCollection } from "../src/lib/search";

type Field = { name?: string };

async function main() {
  const apply = process.env.TYPESENSE_FIELD_UPGRADE === "apply";
  const client = search();
  const info = await client.collections(titlesCollection.name).retrieve();
  const fields = ((info as { fields?: Field[] }).fields ?? []).flatMap((field) => (field.name ? [field.name] : []));
  const add = planTitleFieldUpgrade((info as { fields?: Field[] }).fields ?? []);
  console.log(`documents: ${info.num_documents ?? 0}`);
  console.log(`fields: ${fields.join(", ") || "(none)"}`);
  if (add.length === 0) {
    console.log("No field changes. The collection was not modified.");
    return;
  }
  console.log(`would add: ${add.map((field) => field.name).join(", ")}`);
  if (!apply) {
    console.log("Dry run. Set TYPESENSE_FIELD_UPGRADE=apply to add those optional fields.");
    return;
  }
  await client.collections(titlesCollection.name).update({ fields: add });
  const after = await client.collections(titlesCollection.name).retrieve();
  const afterFields = ((after as { fields?: Field[] }).fields ?? []).flatMap((field) => (field.name ? [field.name] : []));
  console.log(`updated fields: ${afterFields.join(", ")}`);
  console.log(`documents after: ${after.num_documents ?? 0}`);
}

main().catch((err: { httpStatus?: number }) => {
  console.error(`field upgrade failed (${err.httpStatus ?? "no-status"})`);
  process.exit(1);
});
