import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { env } from "@/lib/env";
import { Alert, EmptyState, PageHeader } from "@/components/ui/misc";
import { TestLabConsole } from "@/components/test-lab/test-lab-console";
import { activeSimulations, CATEGORY_LABELS, lastRuns, listRuns, SCENARIOS } from "@/server/test-lab";

export const metadata: Metadata = { title: "Test Lab" };

export default async function TestLabPage() {
  await requireStaff("testlab.run", "/admin/test-lab");
  if (!env.testLabEnabled) {
    return (
      <div>
        <PageHeader title="Test Lab" />
        <EmptyState
          icon={FlaskConical}
          title="Test Lab is disabled in this environment"
          description="Set TEST_LAB_ENABLED=true to allow administrators to run failure and journey scenarios against this deployment."
          className="rounded-xl border border-dashed border-slate-300 bg-white py-16"
        />
      </div>
    );
  }
  const [simulations, last, history] = await Promise.all([activeSimulations(), lastRuns(), listRuns({ page: 1, pageSize: 15 })]);
  return (
    <div>
      <PageHeader
        title="Test Lab"
        description="Trigger real API failures, application errors, slowdowns and complete customer journeys. Every run is recorded with its steps and the records it created."
      />
      <Alert tone="warning" className="mb-6" title="Scenarios act on this environment's real data">
        Journeys register synthetic customers (testlab+…@commercelab.test) and create real orders, payments, refunds and tickets, which appear in reports and the dashboard. Performance delays affect every visitor until they expire or are cleared.
      </Alert>
      <TestLabConsole scenarios={SCENARIOS} categories={CATEGORY_LABELS} initialSimulations={simulations} initialLastRuns={last} initialHistory={history} />
    </div>
  );
}
