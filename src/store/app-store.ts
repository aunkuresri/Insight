import { create } from "zustand";
import { getAppConfig } from "@/config/app-config";
import { INDICATOR_GROUPS, allIndicatorFields, kpiFieldsForGroup, labelForField } from "@/config/indicators";
import {
  ADMIN_LEVELS,
  emptyCrimeFilters,
  emptyFilters,
  getAdminLevel,
  sortMonths,
  type AdminLevelId,
  type CrimeFilters,
  type LayerGroupId,
  type LocationFilters,
} from "@/config/layers";
import { resolveField, resolveFieldName, type FieldInfo } from "@/lib/gis/fields";
import { getMapController } from "@/lib/gis/map-controller";
import {
  loadCascadedUnitOptions,
  loadCrimeFilterOptions,
  queryCrimeAggregates,
  queryJoinedAttributes,
  queryJoinedCrimeAttributes,
  schemaForLevel,
  sumJoinedFields,
  unitsForLevelSelection,
} from "@/lib/gis/table-join";
import { uniqueSorted } from "@/lib/utils";
import { buildBoundaryRenderer, buildChartRenderer, describeMethod, type AppliedLegend } from "@/lib/symbology/renderers";
import {
  fieldsMissingOnLayer,
  materializeJoinedBoundaryRenderer,
} from "@/lib/symbology/join-renderer";

export type RankingRow = {
  name: string;
  value: number;
  columns: Record<string, number>;
};

export type KpiValue = {
  id: string;
  label: string;
  value: number | null;
};

export type CompositionSlice = {
  id: string;
  label: string;
  value: number;
};

type Toast = { kind: "success" | "danger" | "info"; message: string } | null;

const RANKING_COLUMN_COUNT = 3;

/** Top crimes from Crime_Data for the map KPI strip. */
const MAP_INCIDENT_KPI_IDS = [
  "total_cases",
  "murder",
  "robbery",
  "dacoity",
  "theft",
] as const;

function defaultRankingColumns(groupId: string): string[] {
  const group = INDICATOR_GROUPS.find((g) => g.id === groupId);
  const ids = (group?.fields ?? []).map((f) => f.id);
  return ids.slice(0, RANKING_COLUMN_COUNT);
}

type SymFieldsByGroup = Record<LayerGroupId, string[]>;

export type SelectionAncestor = {
  label: string;
  value: string;
};

export type SelectionInfo = {
  unitLabel: string;
  areaName: string;
  ancestors: SelectionAncestor[];
};

type AppState = {
  mapReady: boolean;
  mapError: string | null;
  mapScale: number;
  levelMode: "auto" | "manual";
  autoLevel: AdminLevelId;
  manualLevel: AdminLevelId;
  filters: LocationFilters;
  filterOptions: Record<AdminLevelId, string[]>;
  crimeFilters: CrimeFilters;
  crimeFilterOptions: { units: string[]; years: string[]; months: string[] };
  analyticsGroup: string;
  analyticsMetric: string;
  rankingColumns: string[];
  kpis: KpiValue[];
  mapIncidentKpis: KpiValue[];
  ranking: RankingRow[];
  composition: CompositionSlice[];
  featureCount: number;
  analyticsLoading: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  toast: Toast;
  selectionName: string | null;
  selectionGeometry: unknown | null;
  selectionInfo: SelectionInfo | null;
  symLayerGroup: LayerGroupId;
  symAdminLevel: AdminLevelId | "all";
  symBrowseGroup: string | null;
  symFieldsByGroup: SymFieldsByGroup;
  symScheme: string;
  symSizeField: string;
  symApplying: boolean;
  applied: Record<LayerGroupId, AppliedLegend | null>;
  currentLevel: () => AdminLevelId;
  currentSymFields: () => string[];
  setMapReady: (ready: boolean) => void;
  setMapError: (message: string | null) => void;
  setScale: (level: AdminLevelId, scale: number) => void;
  setLevelMode: (mode: "auto" | "manual") => void;
  setManualLevel: (level: AdminLevelId) => void;
  setFilter: (level: AdminLevelId, value: string | null) => Promise<void>;
  setCrimeFilter: (key: keyof CrimeFilters, value: string | null) => Promise<void>;
  clearFilters: () => Promise<void>;
  refreshFilterOptions: () => Promise<void>;
  refreshAnalytics: () => Promise<void>;
  setAnalyticsGroup: (id: string) => void;
  setRankingColumn: (index: number, fieldId: string) => void;
  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;
  setSymLayerGroup: (id: LayerGroupId) => void;
  setSymAdminLevel: (id: AdminLevelId | "all") => void;
  setSymBrowseGroup: (id: string | null) => void;
  toggleSymField: (id: string) => void;
  removeSymField: (id: string) => void;
  setSymScheme: (scheme: string) => void;
  setSymSizeField: (id: string) => void;
  applySymbology: () => Promise<void>;
  resetSymbology: (group?: LayerGroupId) => void;
  zoomToLevel: (level: AdminLevelId) => Promise<void>;
  zoomToName: (name: string) => Promise<void>;
  clearRankingSelection: () => void;
  setMapSelection: (name: string | null, geometry: unknown | null, info?: SelectionInfo | null) => void;
  clearMapSelection: () => void;
  showToast: (toast: Toast) => void;
};

function nextFilters(current: LocationFilters, level: AdminLevelId, value: string | null): LocationFilters {
  const next = { ...current, [level]: value };
  const ids: AdminLevelId[] = ["division", "district", "upazila", "union"];
  const idx = ids.indexOf(level);
  for (const child of ids.slice(idx + 1)) next[child] = null;
  return next;
}

const initialGroup = getAppConfig().defaultAnalyticsGroup;
const initialColumns = defaultRankingColumns(initialGroup);

let analyticsRequestId = 0;

export const useAppStore = create<AppState>((set, get) => ({
  mapReady: false,
  mapError: null,
  mapScale: 0,
  levelMode: "auto",
  autoLevel: "division",
  manualLevel: "division",
  filters: emptyFilters(),
  filterOptions: { division: [], district: [], upazila: [], union: [] },
  crimeFilters: emptyCrimeFilters(),
  crimeFilterOptions: { units: [], years: [], months: [] },
  analyticsGroup: initialGroup,
  analyticsMetric: initialColumns[0] ?? getAppConfig().defaultMetric,
  rankingColumns: initialColumns,
  kpis: [],
  mapIncidentKpis: [],
  ranking: [],
  composition: [],
  featureCount: 0,
  analyticsLoading: false,
  leftOpen: true,
  rightOpen: true,
  toast: null,
  selectionName: null,
  selectionGeometry: null,
  selectionInfo: null,
  symLayerGroup: "boundary",
  symAdminLevel: "all",
  symBrowseGroup: INDICATOR_GROUPS[0]?.id ?? null,
  symFieldsByGroup: { boundary: [], chart: [] },
  symScheme: "Auto",
  symSizeField: "",
  symApplying: false,
  applied: { boundary: null, chart: null },

  currentLevel: () => (get().levelMode === "auto" ? get().autoLevel : get().manualLevel),

  currentSymFields: () => {
    const { symLayerGroup, symFieldsByGroup } = get();
    return symFieldsByGroup[symLayerGroup] ?? [];
  },

  setMapReady: (ready) => {
    set({ mapReady: ready });
    if (ready) {
      void get().refreshFilterOptions();
      void get().refreshAnalytics();
    }
  },
  setMapError: (message) => set({ mapError: message }),
  setScale: (level, scale) => {
    set({ autoLevel: level, mapScale: scale });
  },
  setLevelMode: (mode) => {
    set({ levelMode: mode, manualLevel: get().autoLevel });
    void get().refreshAnalytics();
  },
  setManualLevel: (level) => {
    set({ manualLevel: level, levelMode: "manual" });
    void get().refreshAnalytics();
  },
  setFilter: async (level, value) => {
    const filters = nextFilters(get().filters, level, value);
    let crimeFilters = get().crimeFilters;
    if (level === "division") {
      crimeFilters = { ...crimeFilters, unit: null };
    }
    const map = getMapController();
    if (map) await map.applyFilters(filters, crimeFilters.unit);
    set({ filters, crimeFilters, selectionName: null, selectionGeometry: null, selectionInfo: null });
    await get().refreshFilterOptions();
    await get().refreshAnalytics();
  },
  setCrimeFilter: async (key, value) => {
    const crimeFilters = { ...get().crimeFilters, [key]: value };
    let filters = get().filters;
    if (key === "unit") {
      filters = { ...filters, district: null, upazila: null, union: null };
    }
    const map = getMapController();
    if (map) await map.applyFilters(filters, crimeFilters.unit);
    set({ crimeFilters, filters, selectionName: null, selectionGeometry: null, selectionInfo: null });
    await get().refreshFilterOptions();
    await get().refreshAnalytics();
  },
  clearFilters: async () => {
    const filters = emptyFilters();
    const crimeFilters = emptyCrimeFilters();
    const map = getMapController();
    if (map) {
      await map.applyFilters(filters, null);
      await map.resetExtent();
    }
    set({ filters, crimeFilters, selectionName: null, selectionGeometry: null, selectionInfo: null });
    await get().refreshFilterOptions();
    await get().refreshAnalytics();
  },
  refreshFilterOptions: async () => {
    const map = getMapController();
    if (!map) return;
    const { filters, crimeFilters } = get();
    const options: Record<AdminLevelId, string[]> = { division: [], district: [], upazila: [], union: [] };

    for (const level of ADMIN_LEVELS) {
      if (level.id === "district" && !crimeFilters.unit) {
        options.district = [];
        continue;
      }
      if (level.id === "upazila" && !filters.district) {
        options.upazila = [];
        continue;
      }
      if (level.id === "union" && !filters.upazila) {
        options.union = [];
        continue;
      }

      const layer = map.findLayer(level.layerTitles.boundary);
      if (!layer) continue;
      const nameField = resolveFieldName(map.schemaOf(layer), level.nameField) ?? level.nameField;

      const clauses: string[] = [];
      if (level.id !== "division" && filters.division) {
        const pField = resolveFieldName(map.schemaOf(layer), "adm1_en") ?? "adm1_en";
        clauses.push(`${pField} = '${filters.division.replaceAll("'", "''")}'`);
      }
      if (level.parentId && level.id !== "district") {
        const parent = getAdminLevel(level.parentId);
        const pValue = filters[parent.id];
        if (pValue) {
          const pField = resolveFieldName(map.schemaOf(layer), parent.nameField) ?? parent.nameField;
          clauses.push(`${pField} = '${pValue.replaceAll("'", "''")}'`);
        }
      }
      // Unit restricts District, Upazila and Union (not Division).
      if (crimeFilters.unit && level.id !== "division") {
        const unitField = resolveFieldName(map.schemaOf(layer), "Unit") ?? "Unit";
        clauses.push(`${unitField} = '${crimeFilters.unit.replaceAll("'", "''")}'`);
      }

      const parentWhere = clauses.length ? clauses.join(" AND ") : "1=1";

      // Prefer hosted admin table when Unit is set — geometry layers may lack Unit,
      // while Division.csv / District.csv / Upazila.csv / Union.csv always have it.
      let loaded: string[] = [];
      if (crimeFilters.unit && level.id !== "division") {
        try {
          const table = map.findLayer(level.tableTitle);
          if (table) {
            const tableClauses: string[] = [
              `Unit = '${crimeFilters.unit.replaceAll("'", "''")}'`,
            ];
            if (filters.division) {
              tableClauses.push(`adm1_en = '${filters.division.replaceAll("'", "''")}'`);
            }
            if (filters.district && (level.id === "upazila" || level.id === "union")) {
              tableClauses.push(`adm2_en = '${filters.district.replaceAll("'", "''")}'`);
            }
            if (filters.upazila && level.id === "union") {
              tableClauses.push(`adm3_en = '${filters.upazila.replaceAll("'", "''")}'`);
            }
            const tw = tableClauses.join(" AND ");
            const rows = await map.queryAttributes(table, {
              where: tw,
              outFields: [level.nameField],
              returnGeometry: false,
              returnDistinctValues: true,
              num: 5000,
            });
            loaded = uniqueSorted(
              rows.map((f) => String(f.attributes[level.nameField] ?? "")).filter(Boolean),
            );
          }
        } catch {
          loaded = [];
        }
      }

      if (loaded.length) {
        options[level.id] = loaded;
        continue;
      }

      try {
        const features = await map.queryAttributes(layer, {
          where: parentWhere,
          outFields: [nameField],
          returnDistinctValues: true,
          returnGeometry: false,
          orderByFields: [nameField],
          num: 5000,
        });
        options[level.id] = uniqueSorted(features.map((f) => String(f.attributes[nameField] ?? "")));
      } catch {
        try {
          const features = await map.queryAttributes(layer, {
            where: parentWhere,
            outFields: [nameField],
            returnGeometry: false,
            num: 5000,
          });
          options[level.id] = uniqueSorted(features.map((f) => String(f.attributes[nameField] ?? "")));
        } catch {
          options[level.id] = [];
        }
      }
    }

    let crimeFilterOptions = { units: [] as string[], years: [] as string[], months: [] as string[] };
    try {
      const loaded = await loadCrimeFilterOptions(map);
      const units = filters.division
        ? await loadCascadedUnitOptions(map, filters.division)
        : [];
      crimeFilterOptions = {
        units,
        years: loaded.years,
        months: sortMonths(loaded.months),
      };
    } catch {
      /* optional */
    }
    set({ filterOptions: options, crimeFilterOptions });
  },
  refreshAnalytics: async () => {
    const map = getMapController();
    if (!map) return;
    const state = get();
    const level = getAdminLevel(state.currentLevel());
    const layer = map.findLayer(level.layerTitles.boundary);
    if (!layer) return;
    const requestId = ++analyticsRequestId;
    set({ analyticsLoading: true });
    try {
      const schema = await schemaForLevel(map, level, layer);
      const where = layer.definitionExpression || "1=1";
      const nameField = resolveFieldName(schema, level.nameField) ?? level.nameField;
      const geometry = state.selectionGeometry ?? map.currentExtent();
      const count = await map.queryCount(layer, where, geometry);
      const group = INDICATOR_GROUPS.find((g) => g.id === state.analyticsGroup);
      const isCrimeGroup = group?.source === "crime" || state.analyticsGroup === "Crimes";
      const groupFields = group?.fields ?? [];
      const kpiFieldDefs = kpiFieldsForGroup(state.analyticsGroup);
      const mapIncidentFieldDefs = MAP_INCIDENT_KPI_IDS.map((id) => ({
        id,
        label: labelForField(id),
      }));

      let kpiValues: KpiValue[] = kpiFieldDefs.map((f) => ({ id: f.id, label: f.label, value: null }));
      let mapIncidentKpis: KpiValue[] = mapIncidentFieldDefs.map((f) => ({
        id: f.id,
        label: f.label,
        value: null,
      }));
      let composition: CompositionSlice[] = [];
      let ranking: RankingRow[] = [];
      let primaryId = state.analyticsMetric;

      if (isCrimeGroup) {
        const units = await unitsForLevelSelection({ map, level, layer, where, geometry });
        const crimeFields = [
          ...new Set([
            ...kpiFieldDefs.map((f) => f.id),
            ...groupFields.map((f) => f.id),
            ...(state.rankingColumns.length ? state.rankingColumns : []),
          ]),
        ];
        const crimeFilterUnit = state.crimeFilters.unit;
        const geoUnits = units.length ? units : null;
        const unitList = crimeFilterUnit ? [crimeFilterUnit] : geoUnits;
        const crime = await queryCrimeAggregates({
          map,
          fieldNames: crimeFields,
          units: unitList,
          crimeFilters: state.crimeFilters,
        });
        kpiValues = kpiFieldDefs.map((f) => ({
          id: f.id,
          label: f.label,
          value: crime.totals[f.id] ?? 0,
        }));
        const incidentResolved = mapIncidentFieldDefs
          .map((f) => {
            const name = resolveFieldName(schema, f.id);
            return name ? { ...f, name } : null;
          })
          .filter(Boolean) as Array<{ id: string; label: string; name: string }>;
        if (incidentResolved.length) {
          const sums = await sumJoinedFields({
            map,
            level,
            layer,
            fieldNames: incidentResolved.map((f) => f.name),
            where,
            geometry,
            unitFilter: state.crimeFilters.unit,
          });
          mapIncidentKpis = mapIncidentFieldDefs.map((f) => {
            const hit = incidentResolved.find((r) => r.id === f.id);
            return { id: f.id, label: f.label, value: hit ? (sums[hit.name] ?? 0) : null };
          });
        }
        composition = groupFields.map((f) => ({
          id: f.id,
          label: f.label,
          value: crime.totals[f.id] ?? 0,
        }));
        const columnIds = state.rankingColumns.length
          ? state.rankingColumns
          : defaultRankingColumns(state.analyticsGroup);
        const primary = columnIds[0];
        primaryId = primary ?? primaryId;
        const sorted = [...crime.byUnit].sort((a, b) => {
          const av = Number(a[primary ?? ""] ?? 0);
          const bv = Number(b[primary ?? ""] ?? 0);
          return (Number.isFinite(bv) ? bv : 0) - (Number.isFinite(av) ? av : 0);
        });
        ranking = sorted.slice(0, getAppConfig().rankingRows).map((row) => {
          const columns: Record<string, number> = {};
          for (const id of columnIds) {
            const n = Number(row[id]);
            columns[id] = Number.isFinite(n) ? n : 0;
          }
          return { name: String(row.Unit ?? "—"), value: columns[primary ?? ""] ?? 0, columns };
        });
      } else {
        const allKpiDefs = [...kpiFieldDefs, ...mapIncidentFieldDefs];
        const resolvedKpis = allKpiDefs
          .map((f) => {
            const name = resolveFieldName(schema, f.id);
            return name ? { id: f.id, label: f.label, name } : null;
          })
          .filter(Boolean) as Array<{ id: string; label: string; name: string }>;
        if (resolvedKpis.length) {
          const sums = await sumJoinedFields({
            map,
            level,
            layer,
            fieldNames: [...new Set(resolvedKpis.map((f) => f.name))],
            where,
            geometry,
            unitFilter: state.crimeFilters.unit,
          });
          const byId = new Map(resolvedKpis.map((f) => [f.id, sums[f.name] ?? 0] as const));
          kpiValues = kpiFieldDefs.map((f) => ({
            id: f.id,
            label: f.label,
            value: byId.has(f.id) ? (byId.get(f.id) ?? null) : null,
          }));
          mapIncidentKpis = mapIncidentFieldDefs.map((f) => ({
            id: f.id,
            label: f.label,
            value: byId.has(f.id) ? (byId.get(f.id) ?? null) : null,
          }));
        }
        const compositionFields = groupFields
          .map((f) => {
            const resolved = resolveField(schema, f.id);
            return resolved ? { ...f, name: resolved.name } : null;
          })
          .filter(Boolean) as Array<{ id: string; label: string; name: string }>;
        if (compositionFields.length) {
          const sums = await sumJoinedFields({
            map,
            level,
            layer,
            fieldNames: compositionFields.map((f) => f.name),
            where,
            geometry,
            unitFilter: state.crimeFilters.unit,
          });
          composition = compositionFields.map((f) => ({
            id: f.id,
            label: f.label,
            value: sums[f.name] ?? 0,
          }));
        }
        const columnIds = state.rankingColumns.length
          ? state.rankingColumns
          : defaultRankingColumns(state.analyticsGroup);
        const resolvedColumns = columnIds
          .map((id) => {
            const info = resolveField(schema, id);
            return info ? { id, name: info.name, label: labelForField(id) } : null;
          })
          .filter(Boolean) as Array<{ id: string; name: string; label: string }>;
        const primary = resolvedColumns[0];
        primaryId = primary?.id ?? primaryId;
        if (primary) {
          const outFields = Array.from(new Set([nameField, ...resolvedColumns.map((c) => c.name)]));
          const rows = await queryJoinedAttributes({
            map,
            level,
            layer,
            where,
            outFields,
            orderByFields: [`${primary.name} DESC`],
            num: getAppConfig().rankingRows,
            geometry,
            unitFilter: state.crimeFilters.unit,
          });
          ranking = rows.map((attrs) => {
            const columns: Record<string, number> = {};
            for (const col of resolvedColumns) {
              const n = Number(attrs[col.name] ?? attrs[col.id]);
              columns[col.id] = Number.isFinite(n) ? n : 0;
            }
            const nm = attrs[nameField] ?? attrs[level.nameField] ?? attrs.Unit ?? "—";
            return { name: String(nm), value: columns[primary.id] ?? 0, columns };
          });
        }
      }

      // Map KPI strip: always top crimes from Crime_Data (respect Unit/Year/Month + geo units).
      try {
        let geoUnits: string[] | null = null;
        try {
          geoUnits = await unitsForLevelSelection({
            map,
            level,
            layer,
            where,
            geometry,
          });
        } catch {
          geoUnits = null;
        }
        const crimeFilterUnit = state.crimeFilters.unit;
        const unitList = crimeFilterUnit
          ? [crimeFilterUnit]
          : geoUnits?.length
            ? geoUnits
            : null;
        const crimeKpis = await queryCrimeAggregates({
          map,
          fieldNames: [...MAP_INCIDENT_KPI_IDS],
          units: unitList,
          crimeFilters: state.crimeFilters,
        });
        mapIncidentKpis = MAP_INCIDENT_KPI_IDS.map((id) => ({
          id,
          label: labelForField(id),
          value: crimeKpis.totals[id] ?? 0,
        }));
      } catch {
        mapIncidentKpis = MAP_INCIDENT_KPI_IDS.map((id) => ({
          id,
          label: labelForField(id),
          value: null,
        }));
      }

      if (requestId !== analyticsRequestId) return;
      set({
        kpis: kpiValues,
        mapIncidentKpis,
        ranking,
        composition,
        featureCount: count,
        analyticsLoading: false,
        analyticsMetric: primaryId,
      });
    } catch (err) {
      if (requestId !== analyticsRequestId) return;
      set({
        analyticsLoading: false,
        toast: {
          kind: "danger",
          message: err instanceof Error ? err.message : "Analytics query failed.",
        },
      });
    }
  },
  setAnalyticsGroup: (id) => {
    const columns = defaultRankingColumns(id);
    set({
      analyticsGroup: id,
      rankingColumns: columns,
      analyticsMetric: columns[0] ?? get().analyticsMetric,
    });
    void get().refreshAnalytics();
  },
  setRankingColumn: (index, fieldId) => {
    const { rankingColumns } = get();
    const allowed = new Set(allIndicatorFields().map((f) => f.id));
    if (!allowed.has(fieldId)) return;
    if (rankingColumns.some((id, i) => i !== index && id === fieldId)) {
      set({
        toast: {
          kind: "info",
          message: "That indicator is already used in another column. Choose a different field.",
        },
      });
      return;
    }
    const next = [...rankingColumns];
    while (next.length <= index) next.push("");
    next[index] = fieldId;
    const cleaned = next.filter(Boolean).slice(0, RANKING_COLUMN_COUNT);
    set({
      rankingColumns: cleaned,
      analyticsMetric: cleaned[0] ?? get().analyticsMetric,
    });
    void get().refreshAnalytics();
  },
  setLeftOpen: (open) => set({ leftOpen: open }),
  setRightOpen: (open) => set({ rightOpen: open }),
  setSymLayerGroup: (id) => {
    if (get().symLayerGroup === id) return;
    set({ symLayerGroup: id });
  },
  setSymAdminLevel: (id) => set({ symAdminLevel: id }),
  setSymBrowseGroup: (id) => set({ symBrowseGroup: id }),
  toggleSymField: (id) => {
    const { symLayerGroup, symFieldsByGroup } = get();
    const current = symFieldsByGroup[symLayerGroup] ?? [];
    const max = symLayerGroup === "chart" ? getAppConfig().chartMaxIndicators : 12;
    let next: string[];
    if (current.includes(id)) {
      next = current.filter((f) => f !== id);
    } else {
      if (current.length >= max) {
        set({ toast: { kind: "info", message: `Select at most ${max} indicators for this method.` } });
        return;
      }
      next = [...current, id];
    }
    set({
      symFieldsByGroup: {
        ...symFieldsByGroup,
        [symLayerGroup]: next,
      },
    });
  },
  removeSymField: (id) => {
    const { symLayerGroup, symFieldsByGroup } = get();
    const current = symFieldsByGroup[symLayerGroup] ?? [];
    set({
      symFieldsByGroup: {
        ...symFieldsByGroup,
        [symLayerGroup]: current.filter((f) => f !== id),
      },
    });
  },
  setSymScheme: (scheme) => set({ symScheme: scheme }),
  setSymSizeField: (id) => set({ symSizeField: id }),
  applySymbology: async () => {
    const map = getMapController();
    if (!map) return;
    const { symLayerGroup, symFieldsByGroup, symScheme, symSizeField } = get();
    const symFields = symFieldsByGroup[symLayerGroup] ?? [];
    const symAdminLevel = "all" as const;
    if (!symFields.length) {
      set({ toast: { kind: "info", message: "Select at least one indicator field." } });
      return;
    }
    set({ symApplying: true });
    try {
      // Clear previous client-side chart layers when re-applying
      if (symLayerGroup === "chart") {
        (map as { clearJoinedChartLayers?: () => void }).clearJoinedChartLayers?.();
      }
      const layers = map.layersFor(symLayerGroup, symAdminLevel);
      if (!layers.length) throw new Error("No matching web map layers were found for that group / level.");
      let lastLegend: AppliedLegend | null = null;
      for (const layer of layers) {
        const levelForLayer =
          ADMIN_LEVELS.find(
            (l) =>
              l.layerTitles.boundary.toLowerCase() === (layer.title || "").toLowerCase() ||
              l.layerTitles.chart.toLowerCase() === (layer.title || "").toLowerCase(),
          ) ?? getAdminLevel(get().currentLevel());
        const schema: FieldInfo[] = await schemaForLevel(map, levelForLayer, layer);
        const resolved = symFields
          .map((id) => {
            const info = resolveField(schema, id);
            return info ? { id, name: info.name, label: labelForField(id) } : null;
          })
          .filter(Boolean) as Array<{ id: string; name: string; label: string }>;
        if (!resolved.length) {
          const crimeIds = new Set(
            (INDICATOR_GROUPS.find((g) => g.id === "Crimes")?.fields ?? []).map((f) => f.id),
          );
          const asCrime = symFields.filter((id) => crimeIds.has(id));
          if (!asCrime.length) {
            throw new Error(
              `None of the selected fields exist on "${layer.title}" or its hosted table "${levelForLayer.tableTitle}".`,
            );
          }
          for (const id of asCrime) {
            resolved.push({ id, name: id, label: labelForField(id) });
          }
        }
        const aliases = Object.fromEntries(resolved.map((f) => [f.name, f.label]));
        const names = resolved.map((f) => f.name);
        const sizeResolved = symSizeField ? resolveField(schema, symSizeField) : null;
        const queryFields = sizeResolved ? [...new Set([...names, sizeResolved.name])] : names;
        const crimeFieldIds = new Set(
          (INDICATOR_GROUPS.find((g) => g.id === "Crimes")?.fields ?? []).map((f) => f.id),
        );
        const useCrimeJoin = resolved.some((f) => crimeFieldIds.has(f.id));
        const { crimeFilters } = get();
        let geoUnits: string[] | null = null;
        try {
          geoUnits = await unitsForLevelSelection({
            map,
            level: levelForLayer,
            layer,
            where: layer.definitionExpression || "1=1",
          });
        } catch {
          geoUnits = null;
        }
        // Include admin name + Unit so materialize can key uniqueValue by nameField.
        const nameKey =
          resolveFieldName(map.schemaOf(layer), levelForLayer.nameField) ??
          levelForLayer.nameField;
        const joinOutFields = [
          ...new Set([
            ...queryFields,
            nameKey,
            levelForLayer.nameField,
            "Unit",
            "Custom_Unit_Code",
            "adm1_en",
            "adm2_en",
            "adm3_en",
            "adm4_en",
          ]),
        ];
        const rows = useCrimeJoin
          ? await queryJoinedCrimeAttributes({
              map,
              level: levelForLayer,
              layer,
              fieldNames: names,
              where: layer.definitionExpression || "1=1",
              crimeFilters,
              units: crimeFilters.unit
                ? [crimeFilters.unit]
                : geoUnits?.length
                  ? geoUnits
                  : null,
            })
          : await queryJoinedAttributes({
              map,
              level: levelForLayer,
              layer,
              outFields: joinOutFields,
              unitFilter: crimeFilters.unit,
            });
        const built =
          symLayerGroup === "chart"
            ? buildChartRenderer({
                rows,
                fields: names,
                aliases,
                requestedScheme: symScheme,
                sizeField: sizeResolved?.name,
                sizeLabel: sizeResolved ? labelForField(symSizeField) : null,
              })
            : buildBoundaryRenderer({
                rows,
                fields: names,
                aliases,
                requestedScheme: symScheme,
              });
        // Indicator fields live on hosted tables, not geometry.
        const layerFields = map.schemaOf(layer);
        const keyField =
          resolveFieldName(layerFields, levelForLayer.nameField) ??
          levelForLayer.nameField;
        const needsJoin =
          fieldsMissingOnLayer(layerFields, names) || useCrimeJoin || rows.length > 0;

        if (symLayerGroup === "chart" && needsJoin) {
          // Pie chart renderer requires attributes on features — build a client-side layer.
          const chartFields = sizeResolved
            ? [...new Set([...names, sizeResolved.name])]
            : names;
          await (map as {
            applyJoinedChartRenderer?: (o: {
              layer: typeof layer;
              rendererJson: typeof built.renderer;
              rows: typeof rows;
              keyField: string;
              valueFields: string[];
            }) => Promise<void>;
          }).applyJoinedChartRenderer?.({
            layer,
            rendererJson: built.renderer,
            rows,
            keyField,
            valueFields: chartFields,
          });
        } else if (symLayerGroup === "boundary" && needsJoin) {
          const rendererToApply = materializeJoinedBoundaryRenderer({
            renderer: built.renderer,
            rows,
            keyField,
            valueFields: names,
          });
          map.applyRenderer(layer, rendererToApply);
          try {
            (layer as { refresh?: () => void }).refresh?.();
          } catch {
            /* optional */
          }
        } else {
          map.applyRenderer(layer, built.renderer);
          try {
            (layer as { refresh?: () => void }).refresh?.();
          } catch {
            /* optional */
          }
        }
        layer.visible = true;
        if (symLayerGroup === "chart") {
          const totalExpr = names
            .map((f) => `When(IsEmpty($feature[${JSON.stringify(f)}]),0,Max($feature[${JSON.stringify(f)}],0))`)
            .join(" + ");
          const expressionInfos = names.map((f, i) => {
            const label = aliases[f] ?? f;
            const fRef = `$feature[${JSON.stringify(f)}]`;
            return {
              name: `slice_${i}`,
              title: label,
              expression: `
                var v = When(IsEmpty(${fRef}), 0, Max(${fRef}, 0));
                var t = ${totalExpr};
                var pct = IIF(t == 0, 0, Round(100 * v / t, 1));
                return Text(v) + " (" + Text(pct) + "%)";
              `,
            };
          });
          const nameFld = schema.find((s) => /adm[1-4]_en/i.test(s.name))?.name;
          layer.popupTemplate = {
            title: nameFld ? `{${nameFld}}` : layer.title || "Chart",
            expressionInfos,
            content: [
              {
                type: "fields",
                fieldInfos: expressionInfos.map((e) => ({
                  fieldName: `expression/${e.name}`,
                  label: e.title,
                })),
              },
            ],
          };
          layer.popupEnabled = true;
          layer.outFields = ["*"];
        }
        lastLegend = built.legend;
      }
      set({
        applied: { ...get().applied, [symLayerGroup]: lastLegend },
        symApplying: false,
        toast: {
          kind: "success",
          message: lastLegend
            ? `${lastLegend.method} applied to ${symLayerGroup} layers.`
            : "Symbology applied.",
        },
      });
      map.syncLegendFilter?.(get().applied);
    } catch (err) {
      set({
        symApplying: false,
        toast: {
          kind: "danger",
          message: err instanceof Error ? err.message : "Symbology apply failed.",
        },
      });
    }
  },
  resetSymbology: (group) => {
    const map = getMapController();
    const target = group ?? get().symLayerGroup;
    if (map) map.resetRenderers(target);
    const applied = { ...get().applied, [target]: null };
    set({
      applied,
      symFieldsByGroup: { ...get().symFieldsByGroup, [target]: [] },
      toast: { kind: "info", message: `${target} symbology reset.` },
    });
    map?.syncLegendFilter?.(applied);
  },
  zoomToLevel: async (level) => {
    const map = getMapController();
    if (map && typeof (map as { zoomToLevel?: (l: AdminLevelId) => Promise<void> }).zoomToLevel === "function") {
      await (map as { zoomToLevel: (l: AdminLevelId) => Promise<void> }).zoomToLevel(level);
    }
  },
  zoomToName: async (name) => {
    const map = getMapController();
    if (map && typeof (map as { zoomToName?: (l: AdminLevelId, n: string) => Promise<void> }).zoomToName === "function") {
      await (map as { zoomToName: (l: AdminLevelId, n: string) => Promise<void> }).zoomToName(get().currentLevel(), name);
    }
  },
  clearRankingSelection: () => {
    getMapController()?.clearHighlight?.();
  },
  setMapSelection: (name, geometry, info = null) => {
    set({
      selectionName: name,
      selectionGeometry: geometry,
      selectionInfo: name ? info ?? null : null,
    });
    void get().refreshAnalytics();
  },
  clearMapSelection: () => {
    set({ selectionName: null, selectionGeometry: null, selectionInfo: null });
    getMapController()?.clearHighlight?.();
    void get().refreshAnalytics();
  },
  showToast: (toast) => set({ toast }),
}));

export { describeMethod };
