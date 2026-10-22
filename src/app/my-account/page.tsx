import { loadAccountDashboard } from "@/lib/account/dashboard";
import { getSessionMember } from "@/lib/account/member";
import { safeAccountPath } from "@/lib/account/paths";
import { planBySlug } from "@/lib/plans";
import { saveSelectedPlan } from "@/lib/auth/users";
import { loginAction, logoutAction } from "./actions";
import { DashboardView } from "./dashboard-view";
import { LoginScreen } from "./login-screen";

export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string; next?: string }> }) {
  const query = await searchParams;
  const plan = planBySlug(query.plan)?.slug ?? null;
  const member = await getSessionMember();
  if (!member) {
    return <LoginScreen plan={plan} nextPath={safeAccountPath(query.next)} action={loginAction} />;
  }
  if (plan) await saveSelectedPlan(member.id, plan);
  const fresh = plan ? { ...member, selectedPlanSlug: plan } : member;
  return <DashboardView dashboard={await loadAccountDashboard(fresh)} logout={logoutAction} />;
}
