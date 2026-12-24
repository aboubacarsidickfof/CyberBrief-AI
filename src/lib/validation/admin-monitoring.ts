import type { SearchParamsRecord } from "@/lib/validation/content";

// Sans Zod : ce module est chargé par le sélecteur de langue, côté client.

const MAX_PAGE = 10_000;

/** Vues du suivi et statuts filtrables de chacune (le premier est le défaut). */
export const MONITORING_VIEWS = {
  /** `attention` : échecs et traitements en cours ou bloqués. */
  items: ["attention", "all", "failed", "processing", "processed", "duplicate"],
  analyses: ["failed", "all", "completed"],
  logs: ["all", "failed", "partial", "running", "success"],
} as const;

export type MonitoringView = keyof typeof MONITORING_VIEWS;
export type MonitoringStatus<V extends MonitoringView = MonitoringView> =
  (typeof MONITORING_VIEWS)[V][number];

export type MonitoringFilters = {
  [V in MonitoringView]: { view: V; status: MonitoringStatus<V>; page: number };
}[MonitoringView];

/** Filtres tolérants : une valeur invalide reprend le défaut de la vue. */
export function parseMonitoringFilters(params: SearchParamsRecord): MonitoringFilters {
  const requested = [params.view].flat()[0];
  const view = requested === "analyses" || requested === "logs" ? requested : "items";
  const statuses: readonly MonitoringStatus[] = MONITORING_VIEWS[view];
  const status = [params.status].flat()[0];
  const page = Number([params.page].flat()[0]);

  return {
    view,
    status: statuses.find((entry) => entry === status) ?? statuses[0],
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
  } as MonitoringFilters;
}
