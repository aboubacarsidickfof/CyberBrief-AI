import "server-only";

import { randomUUID } from "node:crypto";

import { handleAutomationLog } from "@/server/automation/service";

import type { EmailRun } from "./run";

/** Visible dans Administration → Suivi ; un passage sans envoi n'est pas noté. */
export async function withRunLog(
  workflowName: string,
  sentLabel: string,
  pending: Promise<EmailRun>,
): Promise<EmailRun> {
  const run = await pending;
  const { sent, rejected, postponed, reason } = run;

  if (sent + rejected + postponed === 0) {
    return run;
  }

  try {
    await handleAutomationLog({
      runId: `emails-${randomUUID()}`,
      workflowName,
      step: "send",
      status: rejected + postponed === 0 ? "success" : sent > 0 ? "partial" : "failed",
      message: `${sentLabel} : ${sent}. Refusés : ${rejected}. Reportés : ${postponed}.`,
      ...(reason ? { errorDetails: { errors: [reason] } } : {}),
    });
  } catch {
    console.error("[email] run not logged");
  }

  return run;
}
