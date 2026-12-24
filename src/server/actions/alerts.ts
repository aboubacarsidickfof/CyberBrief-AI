"use server";

import { refresh } from "next/cache";

import { getCurrentUser } from "@/lib/auth/dal";
import {
  parseAlertChange,
  parseAlertForm,
  parseNotificationChange,
  type AlertInputError,
} from "@/lib/validation/alerts";
import { parseEmailFrequency } from "@/lib/validation/emails";
import {
  changeAlert,
  changeNotifications,
  saveAlert,
  saveEmailFrequency,
  type AlertResult,
} from "@/server/account/alerts-repository";

export type AlertActionState = "idle" | "signed_out" | AlertInputError | AlertResult;

/** L'identité est relue dans la session à chaque appel. */
async function asReader(run: (userId: string) => Promise<AlertResult>): Promise<AlertActionState> {
  const user = await getCurrentUser();

  if (!user) {
    return "signed_out";
  }

  let result: AlertResult;

  try {
    result = await run(user.id);
  } catch {
    result = "unavailable";
  }

  if (result === "ok") {
    refresh();
  }

  return result;
}

export async function saveAlertAction(
  _previousState: AlertActionState,
  formData: FormData,
): Promise<AlertActionState> {
  const parsed = parseAlertForm(formData);

  return parsed.ok ? asReader((userId) => saveAlert(parsed.alert, userId)) : parsed.code;
}

export async function changeAlertAction(
  _previousState: AlertActionState,
  formData: FormData,
): Promise<AlertActionState> {
  const change = parseAlertChange(formData);

  return change ? asReader((userId) => changeAlert(change, userId)) : "invalid";
}

export async function saveEmailFrequencyAction(
  _previousState: AlertActionState,
  formData: FormData,
): Promise<AlertActionState> {
  const frequency = parseEmailFrequency(formData);

  return frequency ? asReader((userId) => saveEmailFrequency(frequency, userId)) : "invalid";
}

export async function changeNotificationsAction(
  _previousState: AlertActionState,
  formData: FormData,
): Promise<AlertActionState> {
  const change = parseNotificationChange(formData);

  return change ? asReader((userId) => changeNotifications(change, userId)) : "invalid";
}
