import { formatNumber } from "@/lib/utils";
import { INDICATOR_GROUPS } from "@/config/indicators";
import { IndicatorGroupIcon } from "@/components/indicator-group-icon";
import { useAppStore } from "@/store/app-store";

export function KpiStrip() {
  const kpis = useAppStore((s) => s.kpis);
  const loading = useAppStore((s) => s.analyticsLoading);

  return (
    <div className="kpi-grid">
      {kpis.map((kpi) => (
        <article key={kpi.id} className="kpi-card">
          <p>{INDICATOR_GROUPS.some((group) => group.fields.some((field) => field.id === kpi.id)) ? (
            <IndicatorGroupIcon groupId={INDICATOR_GROUPS.find((group) => group.fields.some((field) => field.id === kpi.id))!.id} />
          ) : null} {kpi.label}</p>
          <strong className="tabular-nums">{loading && kpi.value == null ? "…" : formatNumber(kpi.value)}</strong>
        </article>
      ))}
    </div>
  );
}
