import { Badge } from "@/components/ui/badge";
import type { Dictionary } from "@/lib/i18n/types";
import type { ArticleStatus } from "@/types/database";

export function StatusBadge({ status, dict }: { status: ArticleStatus; dict: Dictionary }) {
  return (
    <Badge tone={status === "pending_review" ? "accent" : "neutral"}>
      {dict.admin.status[status]}
    </Badge>
  );
}
