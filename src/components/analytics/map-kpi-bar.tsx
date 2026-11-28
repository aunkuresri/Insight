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
    if (!appliedGroup) {
      const defaults = [
        { id: "crime", label: "Crime" },
        { id: "judgmental", label: "Judgmental" },
        { id: "resilience", label: "Resilience" },
        { id: "total_death", label: "Death" },
        { id: "total_injured", label: "Injured" },
      ];
      return defaults.map((field) => ({
        ...field,
        value: kpis.find((item) => item.id.toLowerCase() === field.id.toLowerCase())?.value ?? null,
      }));
    }

    const limit = appliedGroup === "boundary" ? 2 : 3;
    const selected = (appliedFields[appliedGroup] ?? []).slice(0, limit);
    const instruction = `Apply symbology to ${appliedGroup === "boundary" ? "Boundary" : "Chart"}`;
    return Array.from({ length: limit }, (_, index) => {
      const id = selected[index];
      if (!id) {
        return {
          id: `symbology-slot-${index}`,
          label: "No indicator applied",
          value: null,
          instruction,
        };
      }
      const result = kpis.find((item) => item.id.toLowerCase() === id.toLowerCase());
      return {
        id: `symbology-slot-${index}`,
        label: result?.label ?? labelForField(id),
        value: result?.value ?? null,
      };
    });
  }, [appliedFields, appliedGroup, kpis]);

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
