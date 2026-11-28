import { useMemo } from "react";
import {
  Activity,
  BriefcaseBusiness,
  GraduationCap,
  HeartPulse,
  House,
  MapPinned,
  Scale,
  ShieldAlert,
  Skull,
  Users,
  ChartNoAxesColumn,
} from "lucide-react";
import { labelForField, uniqueKpiDisplayIds } from "@/config/indicators";
import { formatNumber } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";

type Card = { id: string; fieldId: string; label: string; value: number | null };

function iconForIndicator(fieldId: string) {
  const id = fieldId.toLowerCase();
  if (id.includes("crime") || id.includes("incident") || id.includes("dominant")) return ShieldAlert;
  if (id.includes("judgment")) return Scale;
  if (id.includes("resilien")) return Activity;
  if (id.includes("death")) return Skull;
  if (id.includes("injur")) return HeartPulse;
  if (id.includes("population") || id.includes("age_") || id.includes("religion") || id.includes("male_") || id.includes("female_")) return Users;
  if (id.includes("household")) return House;
  if (id.includes("school") || id.includes("college") || id.includes("university") || id.includes("madrasha") || id.includes("kindergarten") || id.includes("educational")) return GraduationCap;
  if (id.includes("employment") || id.includes("youth") || id.includes("job") || id.includes("working")) return BriefcaseBusiness;
  if (id.includes("market") || id.includes("poi")) return MapPinned;
  return ChartNoAxesColumn;
}

/** Persistent KPI cards; applied symbology changes their indicator fields. */
export function MapKpiBar() {
  const kpis = useAppStore((state) => state.kpis);
  const loading = useAppStore((state) => state.analyticsLoading);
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

    const displayIds = uniqueKpiDisplayIds(boundaryFields, chartFields);
    return displayIds.map((id, index) => {
      const result = kpis.find((item) => item.id.toLowerCase() === id.toLowerCase());
      const isApplied = (index < 2 && boundaryFields[index] != null) || (index >= 2 && chartFields[index - 2] != null);
      return {
        id: `kpi-slot-${index}`,
        fieldId: id,
        label: isApplied || !defaults.some((item) => item.id.toLowerCase() === id.toLowerCase())
          ? (result?.label ?? labelForField(id))
          : (defaults[index]?.label ?? labelForField(id)),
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
              <span className="map-kpi-card-icon" aria-hidden="true">
                {(() => {
                  const IndicatorIcon = iconForIndicator(card.fieldId);
                  return <IndicatorIcon size={20} strokeWidth={2} />;
                })()}
              </span>
              <p className="map-kpi-card-label">{card.label}</p>
            </div>
            <strong className="map-kpi-card-value tabular-nums">
              {card.value == null ? (loading ? "…" : "—") : formatNumber(card.value)}
            </strong>
          </article>
        ))}
      </div>
    </div>
  );
}
