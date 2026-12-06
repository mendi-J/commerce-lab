import "server-only";
import type { Prisma, TicketCategory, TicketPriority, TicketStatus } from "@prisma/client";
import { z } from "zod";
import { prisma, type Tx } from "@/lib/db";
import { forbidden, notFound, unprocessable, validationError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { newTicketRef } from "@/lib/ids";
import { parse } from "@/lib/validation";
import { isStaff } from "@/lib/auth/rbac";
import { notify } from "./notifications";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  ACCOUNT_LOGIN: "Account and login",
  PAYMENT: "Payment issues",
  ORDER: "Order issues",
  DELIVERY: "Delivery issues",
  REFUND: "Refund requests",
  PRODUCT_COMPLAINT: "Product complaints",
  TECHNICAL: "Technical issues",
  GENERAL: "General enquiries",
};
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  AWAITING_CUSTOMER: "Awaiting customer",
  ESCALATED: "Escalated",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};
const DEFAULT_PRIORITY: Record<TicketCategory, TicketPriority> = {
  ACCOUNT_LOGIN: "HIGH",
  PAYMENT: "HIGH",
  ORDER: "MEDIUM",
  DELIVERY: "MEDIUM",
  REFUND: "MEDIUM",
  PRODUCT_COMPLAINT: "MEDIUM",
  TECHNICAL: "MEDIUM",
  GENERAL: "LOW",
};
const REOPEN_WINDOW_DAYS = 14;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const MAX_ATTACHMENTS = 3;
const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/plain"];

// ───────────── Attachments ─────────────

export async function readAttachments(files: File[]) {
  const real = files.filter((f) => f && f.size > 0);
  if (real.length > MAX_ATTACHMENTS) throw validationError({ attachments: `Attach up to ${MAX_ATTACHMENTS} files` });
  const out: { fileName: string; mimeType: string; size: number; data: Buffer }[] = [];
  for (const f of real) {
    if (!ATTACHMENT_TYPES.includes(f.type)) throw validationError({ attachments: `${f.name}: use an image, PDF or text file` });
    if (f.size > MAX_ATTACHMENT_BYTES) throw validationError({ attachments: `${f.name} is larger than 2 MB` });
    out.push({ fileName: f.name.replace(/[^\w.\- ]/g, "_").slice(0, 120), mimeType: f.type, size: f.size, data: Buffer.from(await f.arrayBuffer()) });
  }
  return out;
}

export async function getAttachment(actor: Actor, attachmentId: string) {
  const a = await prisma.supportAttachment.findUnique({ where: { id: attachmentId }, include: { ticket: { select: { userId: true } } } });
  if (!a) throw notFound("Attachment");
  if (!isStaff(actor.role as never) && a.ticket.userId !== actor.id) throw notFound("Attachment");
  return a;
}

// ───────────── Assignment ─────────────

/** Round-robin by load: the active support agent with the fewest open tickets. */
async function pickAgent(tx: Tx) {
  const agents = await tx.user.findMany({
    where: { role: { name: "SUPPORT" }, status: "ACTIVE" },
    select: { id: true, _count: { select: { assignedTickets: { where: { status: { in: ["OPEN", "IN_PROGRESS", "ESCALATED", "AWAITING_CUSTOMER"] } } } } } },
  });
  agents.sort((a, b) => a._count.assignedTickets - b._count.assignedTickets);
  return agents[0]?.id ?? null;
}

async function systemMessage(tx: Tx, ticketId: string, body: string, actorId?: string) {
  await tx.supportMessage.create({ data: { ticketId, body, kind: "SYSTEM", authorId: actorId } });
}

// ───────────── Customer actions ─────────────

/** Multipart forms send booleans as strings; z.coerce.boolean() would turn "false" into true. */
const formBoolean = z.preprocess((v) => v === true || v === "true" || v === "1" || v === "on", z.boolean());

export const createTicketSchema = z.object({
  category: z.enum(Object.keys(TICKET_CATEGORY_LABELS) as [TicketCategory, ...TicketCategory[]], { error: "Choose a category" }),
  subject: z.string().trim().min(5, "Subject must be at least 5 characters").max(120),
  description: z.string().trim().min(20, "Describe the issue in at least 20 characters").max(5000),
  orderId: z.string().optional().nullable(),
  paymentReference: z.string().optional().nullable(),
});

export async function createTicket(actor: Actor, input: unknown, files: File[], meta: Meta) {
  const data = parse(createTicketSchema, input);
  const attachments = await readAttachments(files);
  let orderId: string | null = null;
  let paymentId: string | null = null;
  if (data.orderId) {
    const o = await prisma.order.findFirst({ where: { OR: [{ id: data.orderId }, { reference: data.orderId }], userId: actor.id } });
    if (!o) throw validationError({ orderId: "Choose one of your orders" });
    orderId = o.id;
  }
  if (data.paymentReference) {
    const p = await prisma.payment.findFirst({ where: { reference: data.paymentReference, userId: actor.id } });
    if (!p) throw validationError({ paymentReference: "We couldn't find that transaction on your account" });
    paymentId = p.id;
    orderId ??= p.orderId;
  }
  return prisma.$transaction(async (tx) => {
    const agentId = await pickAgent(tx);
    const ticket = await tx.supportTicket.create({
      data: {
        reference: newTicketRef(),
        userId: actor.id,
        category: data.category,
        subject: data.subject,
        description: data.description,
        priority: DEFAULT_PRIORITY[data.category],
        orderId,
        paymentId,
        assignedAgentId: agentId,
      },
    });
    const msg = await tx.supportMessage.create({ data: { ticketId: ticket.id, authorId: actor.id, body: data.description, kind: "MESSAGE" } });
    for (const a of attachments) await tx.supportAttachment.create({ data: { ...a, data: new Uint8Array(a.data), ticketId: ticket.id, messageId: msg.id } });
    if (agentId) await systemMessage(tx, ticket.id, "Ticket assigned to a support agent");
    await audit({ actor, action: "support.ticket_created", entityType: "SupportTicket", entityId: ticket.id, metadata: { reference: ticket.reference, category: data.category, orderId, paymentId, assignedTo: agentId }, ...meta }, tx);
    await notify({ userId: actor.id, type: "TICKET_CREATED", title: `Ticket ${ticket.reference} created`, body: `We've received your request "${data.subject}". An agent will reply soon.`, link: `/account/support/${ticket.id}` }, tx);
    if (agentId) await notify({ userId: agentId, type: "TICKET_UPDATED", title: `New ticket ${ticket.reference}`, body: `${TICKET_CATEGORY_LABELS[data.category]}: ${data.subject}`, link: `/admin/support/${ticket.id}` }, tx);
    return ticket;
  });
}

async function loadTicket(actor: Actor, ticketId: string) {
  const t = await prisma.supportTicket.findFirst({ where: { OR: [{ id: ticketId }, { reference: ticketId }] } });
  if (!t) throw notFound("Ticket");
  if (!isStaff(actor.role as never) && t.userId !== actor.id) throw notFound("Ticket");
  return t;
}

/**
 * Locks the ticket row for the rest of the transaction and returns its current state, so concurrent
 * replies and status changes on one ticket are applied one after another instead of overwriting each other.
 */
async function lockTicket(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "SupportTicket" WHERE "id" = ${id} FOR UPDATE`;
  return tx.supportTicket.findUniqueOrThrow({ where: { id } });
}

export async function addMessage(actor: Actor, ticketId: string, input: unknown, files: File[], meta: Meta) {
  const data = parse(z.object({ body: z.string().trim().min(1, "Write a message").max(5000), internal: formBoolean, setStatus: z.enum(["IN_PROGRESS", "AWAITING_CUSTOMER", "RESOLVED"]).optional() }), input);
  const loaded = await loadTicket(actor, ticketId);
  const staff = isStaff(actor.role as never);
  if (data.internal && !staff) throw forbidden();
  if (loaded.status === "CLOSED" && !staff) throw unprocessable("This ticket is closed. Reopen it to continue the conversation.", "TICKET_CLOSED");
  const attachments = await readAttachments(files);
  return prisma.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, loaded.id);
    const msg = await tx.supportMessage.create({ data: { ticketId: ticket.id, authorId: actor.id, body: data.body, kind: data.internal ? "INTERNAL_NOTE" : "MESSAGE" } });
    for (const a of attachments) await tx.supportAttachment.create({ data: { ...a, data: new Uint8Array(a.data), ticketId: ticket.id, messageId: msg.id } });
    let status = ticket.status;
    if (!data.internal) {
      if (staff) status = data.setStatus ?? (ticket.status === "ESCALATED" ? "ESCALATED" : "AWAITING_CUSTOMER");
      else if (["AWAITING_CUSTOMER", "RESOLVED"].includes(ticket.status)) status = "IN_PROGRESS";
    }
    const assign = staff && !ticket.assignedAgentId && !data.internal ? { assignedAgentId: actor.id } : {};
    await tx.supportTicket.update({
      where: { id: ticket.id },
      data: { status, lastActivityAt: new Date(), ...assign, ...(status === "RESOLVED" ? { resolvedAt: new Date() } : {}) },
    });
    if (status !== ticket.status) await systemMessage(tx, ticket.id, `Status changed to ${TICKET_STATUS_LABELS[status]}`, actor.id);
    await audit({ actor, action: data.internal ? "support.internal_note_added" : staff ? "support.agent_replied" : "support.customer_replied", entityType: "SupportTicket", entityId: ticket.id, metadata: { reference: ticket.reference, status, attachments: attachments.length }, ...meta }, tx);
    if (staff && !data.internal) {
      await notify({ userId: ticket.userId, type: status === "RESOLVED" ? "TICKET_RESOLVED" : "TICKET_UPDATED", title: `New reply on ${ticket.reference}`, body: data.body.slice(0, 160), link: `/account/support/${ticket.id}` }, tx);
    } else if (!staff && ticket.assignedAgentId) {
      await notify({ userId: ticket.assignedAgentId, type: "TICKET_UPDATED", title: `Customer replied on ${ticket.reference}`, body: data.body.slice(0, 160), link: `/admin/support/${ticket.id}` }, tx);
    }
    return msg;
  });
}

export async function reopenTicket(actor: Actor, ticketId: string, input: unknown, meta: Meta) {
  const { reason } = parse(z.object({ reason: z.string().trim().min(5, "Tell us why you're reopening this ticket").max(1000) }), input);
  const ticket = await loadTicket(actor, ticketId);
  if (!["RESOLVED", "CLOSED"].includes(ticket.status)) throw unprocessable("Only resolved or closed tickets can be reopened", "TICKET_NOT_CLOSED");
  const closedAt = ticket.closedAt ?? ticket.resolvedAt ?? ticket.updatedAt;
  if (Date.now() - closedAt.getTime() > REOPEN_WINDOW_DAYS * 86400_000) throw unprocessable(`Tickets can be reopened within ${REOPEN_WINDOW_DAYS} days. Please create a new ticket.`, "REOPEN_WINDOW_CLOSED");
  return prisma.$transaction(async (tx) => {
    await tx.supportMessage.create({ data: { ticketId: ticket.id, authorId: actor.id, body: reason, kind: "MESSAGE" } });
    await systemMessage(tx, ticket.id, "Ticket reopened by customer", actor.id);
    const t = await tx.supportTicket.update({ where: { id: ticket.id }, data: { status: "OPEN", reopenCount: { increment: 1 }, resolvedAt: null, closedAt: null, satisfactionRating: null, satisfactionComment: null, lastActivityAt: new Date() } });
    await audit({ actor, action: "support.ticket_reopened", entityType: "SupportTicket", entityId: ticket.id, metadata: { reference: ticket.reference }, ...meta }, tx);
    if (ticket.assignedAgentId) await notify({ userId: ticket.assignedAgentId, type: "TICKET_UPDATED", title: `${ticket.reference} reopened`, body: reason.slice(0, 160), link: `/admin/support/${ticket.id}` }, tx);
    return t;
  });
}

export async function rateTicket(actor: Actor, ticketId: string, input: unknown) {
  const data = parse(z.object({ rating: z.coerce.number().int().min(1, "Choose a rating").max(5), comment: z.string().trim().max(500).optional() }), input);
  const ticket = await loadTicket(actor, ticketId);
  if (ticket.userId !== actor.id) throw forbidden();
  if (!["RESOLVED", "CLOSED"].includes(ticket.status)) throw unprocessable("You can rate a ticket once it's resolved", "TICKET_NOT_RESOLVED");
  const t = await prisma.supportTicket.update({ where: { id: ticket.id }, data: { satisfactionRating: data.rating, satisfactionComment: data.comment ?? null } });
  await audit({ actor, action: "support.ticket_rated", entityType: "SupportTicket", entityId: ticket.id, metadata: { rating: data.rating } });
  return t;
}

// ───────────── Agent actions ─────────────

export const agentUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "AWAITING_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  assignedAgentId: z.string().nullable().optional(),
  resolutionNote: z.string().trim().max(2000).optional(),
  escalationReason: z.string().trim().max(1000).optional(),
});

export async function agentUpdateTicket(actor: Actor, ticketId: string, input: unknown, meta: Meta) {
  const data = parse(agentUpdateSchema, input);
  const loaded = await loadTicket(actor, ticketId);
  if (data.status === "RESOLVED" && !data.resolutionNote && !loaded.resolutionNote) throw validationError({ resolutionNote: "Add a resolution note" });
  if (data.status === "ESCALATED" && !data.escalationReason) throw validationError({ escalationReason: "Explain why this needs escalation" });
  if (data.assignedAgentId) {
    const agent = await prisma.user.findFirst({ where: { id: data.assignedAgentId, role: { name: { in: ["SUPPORT", "ADMIN"] } }, status: "ACTIVE" } });
    if (!agent) throw validationError({ assignedAgentId: "Choose an active support agent" });
  }
  return prisma.$transaction(async (tx) => {
    const ticket = await lockTicket(tx, loaded.id);
    const changes: string[] = [];
    const update: Prisma.SupportTicketUpdateInput = { lastActivityAt: new Date() };
    if (data.priority && data.priority !== ticket.priority) {
      update.priority = data.priority;
      changes.push(`Priority changed to ${data.priority.toLowerCase()}`);
    }
    if (data.assignedAgentId !== undefined && data.assignedAgentId !== ticket.assignedAgentId) {
      update.assignedAgent = data.assignedAgentId ? { connect: { id: data.assignedAgentId } } : { disconnect: true };
      const name = data.assignedAgentId ? await tx.user.findUnique({ where: { id: data.assignedAgentId }, select: { firstName: true, lastName: true } }) : null;
      changes.push(name ? `Assigned to ${name.firstName} ${name.lastName}` : "Unassigned");
    }
    if (data.status && data.status !== ticket.status) {
      update.status = data.status;
      changes.push(`Status changed to ${TICKET_STATUS_LABELS[data.status]}`);
      if (data.status === "RESOLVED") update.resolvedAt = new Date();
      if (data.status === "CLOSED") update.closedAt = new Date();
      if (data.status === "ESCALATED") {
        update.escalatedAt = new Date();
        if (ticket.priority === "LOW" || ticket.priority === "MEDIUM") {
          update.priority = "HIGH";
          changes.push("Priority raised to high");
        }
      }
    }
    if (data.resolutionNote) update.resolutionNote = data.resolutionNote;
    const t = await tx.supportTicket.update({ where: { id: ticket.id }, data: update });
    for (const c of changes) await systemMessage(tx, ticket.id, c, actor.id);
    if (data.escalationReason && data.status === "ESCALATED") {
      await tx.supportMessage.create({ data: { ticketId: ticket.id, authorId: actor.id, body: `Escalated: ${data.escalationReason}`, kind: "INTERNAL_NOTE" } });
    }
    if (data.resolutionNote && data.status === "RESOLVED") {
      await tx.supportMessage.create({ data: { ticketId: ticket.id, authorId: actor.id, body: data.resolutionNote, kind: "MESSAGE" } });
    }
    const action =
      data.status === "ESCALATED" ? "support.ticket_escalated" : data.status === "RESOLVED" ? "support.ticket_resolved" : data.status === "CLOSED" ? "support.ticket_closed" : data.assignedAgentId !== undefined ? "support.ticket_assigned" : "support.ticket_updated";
    await audit({ actor, action, entityType: "SupportTicket", entityId: ticket.id, metadata: { reference: ticket.reference, changes }, ...meta }, tx);
    if (data.status === "RESOLVED") {
      await notify({ userId: ticket.userId, type: "TICKET_RESOLVED", title: `${ticket.reference} resolved`, body: data.resolutionNote ?? "Your support ticket has been resolved. Let us know how we did.", link: `/account/support/${ticket.id}` }, tx);
    } else if (data.status && data.status !== ticket.status && data.status !== "ESCALATED") {
      await notify({ userId: ticket.userId, type: "TICKET_UPDATED", title: `${ticket.reference} updated`, body: `Your ticket is now ${TICKET_STATUS_LABELS[data.status].toLowerCase()}.`, link: `/account/support/${ticket.id}` }, tx);
    }
    if (data.assignedAgentId && data.assignedAgentId !== actor.id && data.assignedAgentId !== ticket.assignedAgentId) {
      await notify({ userId: data.assignedAgentId, type: "TICKET_UPDATED", title: `${ticket.reference} assigned to you`, body: ticket.subject, link: `/admin/support/${ticket.id}` }, tx);
    }
    return t;
  });
}

// ───────────── Queries ─────────────

export const ticketFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["OPEN", "IN_PROGRESS", "AWAITING_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED", "active"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  category: z.enum(Object.keys(TICKET_CATEGORY_LABELS) as [TicketCategory, ...TicketCategory[]]).optional(),
  assignee: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function listTickets(actor: Actor, filter: Record<string, unknown>) {
  const f = parse(ticketFilterSchema, filter);
  const staff = isStaff(actor.role as never);
  const where: Prisma.SupportTicketWhereInput = {
    ...(staff ? {} : { userId: actor.id }),
    ...(f.status === "active" ? { status: { in: ["OPEN", "IN_PROGRESS", "AWAITING_CUSTOMER", "ESCALATED"] } } : f.status ? { status: f.status } : {}),
    ...(f.priority ? { priority: f.priority } : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(staff && f.assignee === "me" ? { assignedAgentId: actor.id } : staff && f.assignee === "unassigned" ? { assignedAgentId: null } : staff && f.assignee && f.assignee !== "all" ? { assignedAgentId: f.assignee } : {}),
    ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" } }, { subject: { contains: f.q, mode: "insensitive" } }, ...(staff ? [{ user: { email: { contains: f.q, mode: "insensitive" as const } } }] : [])] } : {}),
  };
  const [items, total, counts] = await Promise.all([
    prisma.supportTicket.findMany({
      where,
      orderBy: staff ? [{ lastActivityAt: "desc" }] : [{ updatedAt: "desc" }],
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        assignedAgent: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { messages: { where: { kind: "MESSAGE" } } } },
      },
    }),
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.groupBy({ by: ["status"], where: staff ? {} : { userId: actor.id }, _count: { _all: true } }),
  ]);
  return { items, total, page: f.page, pageSize: f.pageSize, statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) };
}

export async function getTicket(actor: Actor, ticketId: string) {
  const base = await loadTicket(actor, ticketId);
  const staff = isStaff(actor.role as never);
  const t = await prisma.supportTicket.findUniqueOrThrow({
    where: { id: base.id },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, createdAt: true, status: true } },
      assignedAgent: { select: { id: true, firstName: true, lastName: true } },
      order: { select: { id: true, reference: true, status: true, paymentStatus: true, total: true, createdAt: true } },
      payment: { select: { id: true, reference: true, method: true, status: true, amount: true, failureReason: true, createdAt: true } },
      messages: {
        where: staff ? {} : { kind: { not: "INTERNAL_NOTE" } },
        orderBy: { createdAt: "asc" },
        include: {
          author: { select: { id: true, firstName: true, lastName: true, role: { select: { name: true } } } },
          attachments: { select: { id: true, fileName: true, mimeType: true, size: true } },
        },
      },
    },
  });
  if (!staff) return { ...t, customerContext: null };
  // Agents see the customer's recent orders and transactions — never card numbers or credentials.
  const [orders, payments, otherTickets] = await Promise.all([
    prisma.order.findMany({ where: { userId: t.userId }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, reference: true, status: true, paymentStatus: true, total: true, createdAt: true } }),
    prisma.payment.findMany({ where: { userId: t.userId }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, reference: true, method: true, status: true, amount: true, failureCode: true, failureReason: true, createdAt: true, orderId: true } }),
    prisma.supportTicket.count({ where: { userId: t.userId, id: { not: t.id } } }),
  ]);
  return { ...t, customerContext: { orders, payments, otherTickets } };
}

export async function listAgents() {
  return prisma.user.findMany({
    where: { role: { name: { in: ["SUPPORT", "ADMIN"] } }, status: "ACTIVE" },
    select: { id: true, firstName: true, lastName: true, role: { select: { name: true } } },
    orderBy: { firstName: "asc" },
  });
}
