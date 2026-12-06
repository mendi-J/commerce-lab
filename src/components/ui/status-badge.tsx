import { Badge, type Tone } from "./misc";

const MAP: Record<string, [string, Tone]> = {
  // Orders
  AWAITING_PAYMENT: ["Awaiting payment", "amber"],
  PAYMENT_PENDING: ["Payment pending", "amber"],
  CONFIRMED: ["Confirmed", "blue"],
  PROCESSING: ["Processing", "blue"],
  READY_FOR_DISPATCH: ["Ready for dispatch", "violet"],
  SHIPPED: ["Shipped", "violet"],
  OUT_FOR_DELIVERY: ["Out for delivery", "violet"],
  DELIVERED: ["Delivered", "green"],
  CANCELLED: ["Cancelled", "slate"],
  REFUND_REQUESTED: ["Refund requested", "amber"],
  REFUNDED: ["Refunded", "slate"],
  // Order payment status
  UNPAID: ["Unpaid", "slate"],
  PAID: ["Paid", "green"],
  PARTIALLY_REFUNDED: ["Partially refunded", "amber"],
  // Payments
  INITIATED: ["Initiated", "slate"],
  PENDING: ["Pending", "amber"],
  SUCCESSFUL: ["Successful", "green"],
  FAILED: ["Failed", "red"],
  REVERSED: ["Reversed", "slate"],
  // Refunds
  REQUESTED: ["Requested", "amber"],
  UNDER_REVIEW: ["Under review", "blue"],
  APPROVED: ["Approved", "blue"],
  REJECTED: ["Rejected", "red"],
  COMPLETED: ["Completed", "green"],
  // Tickets
  OPEN: ["Open", "blue"],
  IN_PROGRESS: ["In progress", "violet"],
  AWAITING_CUSTOMER: ["Awaiting customer", "amber"],
  ESCALATED: ["Escalated", "red"],
  RESOLVED: ["Resolved", "green"],
  CLOSED: ["Closed", "slate"],
  // Priority
  LOW: ["Low", "slate"],
  MEDIUM: ["Medium", "blue"],
  HIGH: ["High", "amber"],
  CRITICAL: ["Critical", "red"],
  // Products / users / reviews
  ACTIVE: ["Active", "green"],
  DRAFT: ["Draft", "slate"],
  INACTIVE: ["Inactive", "slate"],
  ARCHIVED: ["Archived", "slate"],
  DEACTIVATION_REQUESTED: ["Deactivation requested", "amber"],
  DEACTIVATED: ["Deactivated", "slate"],
  SUSPENDED: ["Suspended", "red"],
  PUBLISHED: ["Published", "green"],
  HIDDEN: ["Hidden", "slate"],
  IN_STOCK: ["In stock", "green"],
  LOW_STOCK: ["Low stock", "amber"],
  OUT_OF_STOCK: ["Out of stock", "red"],
  SUCCESS: ["Success", "green"],
  FAILURE: ["Failure", "red"],
  RUNNING: ["Running", "blue"],
  PASSED: ["Passed", "green"],
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const [label, tone] = MAP[status] ?? [status.replace(/_/g, " ").toLowerCase(), "slate" as Tone];
  return (
    <Badge tone={tone} className={className}>
      {label}
    </Badge>
  );
}

export const statusLabel = (s: string) => MAP[s]?.[0] ?? s.replace(/_/g, " ").toLowerCase();
