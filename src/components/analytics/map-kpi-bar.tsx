import { useMemo } from "react";
import { labelForField } from "@/config/indicators";
import { formatNumber } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

type Card = { id: string; label: string; value: number | null; instruction?: string };

/** Persistent KPI cards; applied symbology changes their indicator fields. */
export function MapKpiBar() {
  const kpis = useAppStore((state) => state.kpis);
  const loading = useAppStore((state) => state.analyticsLoading);
  const appliedGroup = useAppStore((state) => state.kpiSymbologyGroup);
  const appliedFields = useAppStore((state) => state.kpiSymbologyFields);

  const cards = useMemo<Card[]>(() => {
    const defaults = [
      { id: "crime", label: "Crime" },
      { id: "judgmental", label: "Judgmental" },
      { id: "resilience", label: "Resilience" },
      { id: "total_death", label: "Death" },
      { id: "total_injured", label: "Injured" },
    ];
    const boundaryFields = (appliedFields.boundary ?? []).slice(0, 2);
    const chartFields = (appliedFields.chart ?? []).slice(0, 3);

    return defaults.map((fallback, index) => {
      const appliedId = index < 2
        ? boundaryFields[index]
        : chartFields[index - 2];
      const id = appliedId ?? fallback.id;
      const result = kpis.find((item) => item.id.toLowerCase() === id.toLowerCase());
      return {
        id: `kpi-slot-${index}`,
        label: appliedId ? (result?.label ?? labelForField(appliedId)) : fallback.label,
        value: result?.value ?? null,
      };
    });
  }, [appliedFields, kpis]);

  const tones = ["blue", "green", "yellow", "red", "blue"] as const;
  return (
    <div className="map-kpi-bar">
      <div className="map-kpi-scroll">
        {cards.map((card, index) => (
          <article
            key={card.id}
            className={`map-kpi-card map-kpi-card--${tones[index % tones.length]}`}
          >
            <div className="map-kpi-card-head">
              <span className="map-kpi-card-icon" aria-hidden>
                <calcite-icon icon="chart-bar" scale="l" />
              </span>
              <p className="map-kpi-card-label">{card.label}</p>
            </div>
            <strong className="map-kpi-card-value tabular-nums">
              {card.instruction ? "—" : card.value == null ? (loading ? "…" : "—") : formatNumber(card.value)}
            </strong>
            <p className="map-kpi-card-insight">{card.instruction ?? "Feature-layer attribute"}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
