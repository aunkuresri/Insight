import { useMemo } from "react";
import { formatNumber } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

/** Compact overview cards sourced from the currently selected feature-layer indicators. */
export function MapKpiBar() {
  const kpis = useAppStore((state) => state.kpis);
  const loading = useAppStore((state) => state.analyticsLoading);
  // Keep KPI cards mounted when a field is unavailable at the current
  // administrative level. Filtering null values made the strip disappear on zoom.
  const cards = useMemo(() => (kpis ?? []).slice(0, 5), [kpis]);

  if (!cards.length && !loading) return null;

  const tones = ["blue", "green", "yellow", "red", "blue"] as const;
  return (
    <div className="map-kpi-bar">
      <div className="map-kpi-scroll">
        {(cards.length ? cards : Array.from({ length: 5 }, (_, index) => ({
          id: `loading-${index}`, label: "Indicator", value: null,
        }))).map((card, index) => (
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
              {card.value == null ? (loading ? "…" : "—") : formatNumber(card.value)}
            </strong>
            <p className="map-kpi-card-insight">Feature-layer attribute</p>
          </article>
        ))}
      </div>
    </div>
  );
}
