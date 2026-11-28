import { useMemo } from "react";
import { kpiFieldsForGroup } from "@/config/indicators";
import { formatNumber } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

/** Persistent overview cards. Their layout stays mounted while values refresh. */
export function MapKpiBar() {
  const kpis = useAppStore((state) => state.kpis);
  const loading = useAppStore((state) => state.analyticsLoading);
  const group = useAppStore((state) => state.analyticsGroup);

  // Always reserve the same five card slots. Use the selected group's field
  // definitions as labels so an empty/loading result never removes the strip.
  const cards = useMemo(() => {
    const definitions = kpiFieldsForGroup(group).slice(0, 5);
    return Array.from({ length: 5 }, (_, index) => {
      const definition = definitions[index];
      const result = definition ? kpis.find((item) => item.id === definition.id) : undefined;
      return {
        id: `kpi-slot-${index}`,
        label: definition?.label ?? result?.label ?? "Indicator",
        value: result?.value ?? null,
      };
    });
  }, [group, kpis]);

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
              {card.value == null ? (loading ? "…" : "—") : formatNumber(card.value)}
            </strong>
            <p className="map-kpi-card-insight">Feature-layer attribute</p>
          </article>
        ))}
      </div>
    </div>
  );
}
