import { listAddresses, type AddressRecord } from "./addresses";
import type { SessionMember } from "./member";
import { listMemberOrders, type MemberOrder } from "./orders";
import { listPaymentMethods, type PaymentMethodRecord } from "./payment-methods";
import { readMemberPlanStatus, type MemberPlanStatus } from "./plan-status";

export type AccountDashboard = {
  member: SessionMember;
  orders: MemberOrder[];
  planStatus: MemberPlanStatus;
  addresses: AddressRecord[];
  paymentMethods: PaymentMethodRecord[];
};

export async function loadAccountDashboard(member: SessionMember): Promise<AccountDashboard> {
  const [orders, planStatus, addresses, paymentMethods] = await Promise.all([
    listMemberOrders(member.id),
    readMemberPlanStatus(member.id),
    listAddresses(member.id),
    listPaymentMethods(member.id),
  ]);
  return { member, orders, planStatus, addresses, paymentMethods };
}
