"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/dal";
import { parseRoleForm } from "@/lib/validation/admin-users";
import { createUserRepository } from "@/server/admin/user-repository";
import { changeUserRole, type ChangeRoleResult } from "@/server/admin/users";

export type RoleActionState =
  | { status: "idle" }
  | { status: "success" }
  | {
      status: "error";
      code: Exclude<ChangeRoleResult["status"], "ok"> | "forbidden" | "invalid";
    };

/** Le rôle de l'appelant est revérifié à chaque appel. */
export async function changeRoleAction(
  _previousState: RoleActionState,
  formData: FormData,
): Promise<RoleActionState> {
  const user = await getCurrentUser();

  if (user?.role !== "admin") {
    return { status: "error", code: "forbidden" };
  }

  const request = parseRoleForm(formData);

  if (!request) {
    return { status: "error", code: "invalid" };
  }

  let result: ChangeRoleResult;

  try {
    const repository = await createUserRepository();
    result = repository
      ? await changeUserRole(request, { repository, actorId: user.id })
      : { status: "unavailable" };
  } catch {
    result = { status: "unavailable" };
  }

  if (result.status !== "ok") {
    return { status: "error", code: result.status };
  }

  revalidatePath("/[locale]", "layout");
  return { status: "success" };
}
