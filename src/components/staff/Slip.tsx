import type { BoxDetail } from "@/lib/staff/boxes";
import { FORMAT_LABEL } from "@/lib/catalog/types";
import { now, shopDay } from "@/lib/clock";
import { RETURN_DAY, RETURN_WINDOW_STARTS } from "@/lib/rentals/rules";
import { SERVICE } from "./labels";
import { Barcode } from "./parts";

/** The packing slip that goes in the box: what to pick from the shelf, and for the member how to send it back. */
export function Slip({ box }: { box: BoxDetail }) {
  const { address } = box;
  const hasReturnDate = shopDay(box.shippedAt ?? now()) >= RETURN_WINDOW_STARTS;
  return (
    <section className="st-paper" aria-label={`Packing slip for box ${box.number}`}>
      <div className="st-slip-top">
        <div>
          <h1>Box {box.number}</h1>
          <p>Choovie Rentals, {SERVICE[box.service] ?? box.service}</p>
        </div>
        <Barcode text={`BOX-${box.number}`} />
      </div>
      {address ? (
        <address>
          {address.fullName}<br />
          {address.line1}<br />
          {address.line2 ? <>{address.line2}<br /></> : null}
          {address.city}, {address.region} {address.postalCode}
        </address>
      ) : null}
      {box.orders.filter((order) => order.note).map((order) => <p key={order.id}>Note with order {order.slot}: {order.note}</p>)}
      <table>
        <thead><tr><th scope="col">Disc</th><th scope="col">Format</th><th scope="col">Code</th></tr></thead>
        <tbody>
          {box.items.map((item) => (
            <tr key={item.id}>
              <td>{item.name}{item.kind === "replacement" ? " (free replacement)" : ""}</td>
              <td className="whitespace-nowrap">{FORMAT_LABEL[item.format]}</td>
              <td className="st-code">{item.code ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Mail your discs back</h2>
      <ol>
        <li>Put every disc back in its sleeve and in this box.</li>
        <li>Stick the return label over the shipping label and tape the box shut.</li>
        <li>Drop it in any blue USPS mailbox{hasReturnDate ? ` within ${RETURN_DAY} days of delivery` : ""}.</li>
      </ol>
      <p>Did a disc arrive damaged? Email customersupport@choovierentals.com before you send it back. The replacement is free.</p>
    </section>
  );
}
