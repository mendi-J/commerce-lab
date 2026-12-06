import { ShieldAlert } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";

export default function AdminForbidden() {
  return <EmptyState icon={ShieldAlert} title="You don't have access to this area" description="Your role doesn't include permission for this page. Ask an administrator if you need access." action={<ButtonLink href="/admin" variant="outline">Back to dashboard</ButtonLink>} />;
}
