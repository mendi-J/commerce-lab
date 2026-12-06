import "server-only";
import { prisma } from "./db";
import { env } from "./env";

/**
 * Development email simulation. No email provider is required: messages are stored in
 * the EmailMessage table and visible at /dev/mailbox when DEV_MAILBOX_ENABLED=true.
 */
export async function sendEmail(input: { to: string; subject: string; body: string; template: string }) {
  await prisma.emailMessage.create({ data: input });
  if (!env.isProd && process.env.NODE_ENV !== "test") {
    console.log(`[email:${input.template}] to=${input.to} subject="${input.subject}"\n${input.body}`);
  }
}
