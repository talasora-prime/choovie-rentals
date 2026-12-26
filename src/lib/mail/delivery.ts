/** Email leaves the server only with EMAIL_DELIVERY=live. The preview site keeps everything for staff to read. */
export function deliveryIsLive(): boolean {
  return process.env.EMAIL_DELIVERY?.trim() === "live";
}
