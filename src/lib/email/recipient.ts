const ONE_ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/** Why an address may not get email from us, or null when it may. Choovie's own mailboxes are never written to. */
export function refusedRecipient(to: string): string | null {
  const address = to.trim().toLowerCase();
  if (!ONE_ADDRESS.test(address)) return "Not one valid email address.";
  const domain = address.slice(address.lastIndexOf("@") + 1).replace(/\.+$/, "");
  if (domain === "choovierentals.com" || domain.endsWith(".choovierentals.com")) return "Email to choovierentals.com is not allowed.";
  return null;
}
