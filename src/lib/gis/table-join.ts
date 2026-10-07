/**
 * Hosted table access + join helpers.
 *
 * Join rules (explicit):
 *   1) Crime_Data hosted table → join on Unit field ONLY.
 *   2) All other indicators → administrative name fields on the geometry layer:
 *        Division: adm1_en | District: adm2_en | Upazila: adm3_en | Union: adm4_en
 *   3) Mixed Crime + other indicators → Crime values still join on Unit only;
 *      other indicator values come from adm* attributes (no Crime join on adm*).
 *
 * Crime_Data is aggregated by Unit (and year/month / dateFilter when set).
 */

import {
  ADMIN_LEVELS,
  CRIME_TABLE,
  type AdminLevel,
  type AdminLevelId,
  type CrimeFilters,
} from "@/config/layers";
import { rowMatchesDateFilter } from "@/lib/gis/date-filter";
import { toFieldInfoFromEsri, type FieldInfo } from "@/lib/gis/fields";
import type { EsriFeature, EsriLayer } from "@/lib/gis/map-controller";

type TableCacheEntry = {
  rows: Array<Record<string, unknown>>;
  fields: FieldInfo[];
  loadedAt: number;
};

const tableCache = new Map<string, TableCacheEntry>();
const CACHE_TTL_MS = 30 * 60 * 1000;

function attrGet(attrs: Record<string, unknown>, field: string): unknown {
  if (field in attrs) return attrs[field];
  const lower = field.toLowerCase();
  for (const key of Object.keys(attrs)) {
    if (key.toLowerCase() === lower) return attrs[key];
  }
  return undefined;
}

function normalizeKeyPart(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

/** Align common BD spelling variants (Barishal/Barisal, Chattogram/Chittagong). */
function normalizePlaceName(value: unknown): string {
  let s = normalizeKeyPart(value);
  if (!s) return s;
  s = s.replace(/\s+/g, " ");
  const pairs: Array<[RegExp, string]> = [
    [/\bbarishal\b/g, "barisal"],
    [/\bchattogram\b/g, "chittagong"],
    [/\bbogura\b/g, "bogra"],
    [/\bjashore\b/g, "jessore"],
    [/\bcumilla\b/g, "comilla"],
  ];
  for (const [re, to] of pairs) s = s.replace(re, to);
  return s;
}

export function buildJoinKey(
  attrs: Record<string, unknown>,
  joinFields: string[],
): string {
  const parts: string[] = [];
  for (const field of joinFields) {
    const v = attrGet(attrs, field);
    if (v == null || String(v).trim() === "") continue;
    parts.push(`${field.toLowerCase()}=${normalizeKeyPart(v)}`);
  }
  return parts.join("|");
}

export function buildJoinKeyFallbacks(
  attrs: Record<string, unknown>,
  joinFields: string[],
): string[] {
  const keys: string[] = [];
  const primary = buildJoinKey(attrs, joinFields);
  if (primary) keys.push(primary);
  for (const field of joinFields) {
    const v = attrGet(attrs, field);
    if (v == null || String(v).trim() === "") continue;
    keys.push(`${field.toLowerCase()}=${normalizeKeyPart(v)}`);
  }
  return keys;
}

export type MapLike = {
  findLayer: (title: string) => EsriLayer | null;
  featureLayers: () => EsriLayer[];
  queryAttributes: (
    layer: EsriLayer,
    options?: {
      where?: string;
      outFields?: string[];
      orderByFields?: string[];
      num?: number;
      returnGeometry?: boolean;
      returnDistinctValues?: boolean;
      geometry?: unknown | null;
    },
  ) => Promise<EsriFeature[]>;
};

function normalizeTableTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/\.csv$/i, "")
    .replace(/[\s_\-]+/g, "");
}

function matchTableLayer(map: MapLike, title: string): EsriLayer | null {
  const wanted = title.trim().toLowerCase();
  const wantedNorm = normalizeTableTitle(title);
  const exact = map.findLayer(title);
  if (exact) return exact;
  const alt = wanted.endsWith(".csv") ? wanted.slice(0, -4) : `${wanted}.csv`;
  const altHit = map.findLayer(alt);
  if (altHit) return altHit;
  for (const layer of map.featureLayers()) {
    const t = (layer.title || "").trim().toLowerCase();
    if (t === wanted || t === alt) return layer;
    if (t === `${wanted} table` || t === `table ${wanted}`) return layer;
    if (normalizeTableTitle(t) === wantedNorm) return layer;
  }
  return null;
}

export function findHostedTable(map: MapLike, title: string): EsriLayer | null {
  return matchTableLayer(map, title);
}

export function findAdminTable(map: MapLike, levelId: AdminLevelId): EsriLayer | null {
  const level = ADMIN_LEVELS.find((l) => l.id === levelId);
  if (!level) return null;
  return findHostedTable(map, level.tableTitle);
}

export function findCrimeTable(map: MapLike): EsriLayer | null {
  const titles = [
    CRIME_TABLE.title,
    ...((CRIME_TABLE as { titleAliases?: readonly string[] }).titleAliases ?? []),
  ];
  for (const t of titles) {
    const hit = findHostedTable(map, t);
    if (hit) return hit;
  }
  for (const layer of map.featureLayers()) {
    const n = normalizeTableTitle(layer.title || "");
    if (n.includes("crime") && (n.includes("data") || n === "crime")) return layer;
  }
  return null;
}

export async function resolveCrimeUnitCodes(
  map: MapLike,
  unitName: string,
): Promise<string[]> {
  if (!unitName?.trim()) return [];
  const table = findCrimeTable(map);
  if (!table) return [];
  const { rows } = await loadTableRows(map, table);
  const want = unitName.trim().toLowerCase();
  const wantNorm = normalizePlaceName(unitName);
  const codes = new Set<string>();
  for (const row of rows) {
    const u = String(attrGet(row, "unit") ?? attrGet(row, "Unit") ?? "")
      .trim()
      .toLowerCase();
    if (u !== want && normalizePlaceName(u) !== wantNorm) continue;
    const code = String(
      attrGet(row, "custom_unit_code") ?? attrGet(row, "Custom_Unit_Code") ?? "",
    ).trim();
    if (code) codes.add(code);
  }
  return [...codes];
}

export async function loadTableRows(
  map: MapLike,
  table: EsriLayer,
  force = false,
): Promise<TableCacheEntry> {
  const cacheKey = table.id || table.title || table.url || "table";
  const cached = tableCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) {
    return cached;
  }

  const features = await map.queryAttributes(table, {
    where: "1=1",
    outFields: ["*"],
    returnGeometry: false,
    num: 50_000,
  });
  const rows = features.map((f) => ({ ...(f.attributes ?? {}) }));
  const fields = toFieldInfoFromEsri(table.fields ?? []);
  const entry: TableCacheEntry = { rows, fields, loadedAt: Date.now() };
  tableCache.set(cacheKey, entry);
  return entry;
}

export function clearTableCache(): void {
  tableCache.clear();
}

export function indexTableRows(
  rows: Array<Record<string, unknown>>,
  joinFields: string[],
): Map<string, Record<string, unknown>> {
  const index = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    for (const key of buildJoinKeyFallbacks(row, joinFields)) {
      if (!key) continue;
      if (!index.has(key)) index.set(key, row);
    }
  }
  return index;
}

export function mergeRow(
  layerAttrs: Record<string, unknown>,
  tableIndex: Map<string, Record<string, unknown>>,
  joinFields: string[],
): Record<string, unknown> {
  const merged = { ...layerAttrs };
  for (const key of buildJoinKeyFallbacks(layerAttrs, joinFields)) {
    const hit = tableIndex.get(key);
    if (hit) {
      return { ...merged, ...hit };
    }
  }
  return merged;
}

function rowMatchesCrimeFilters(
  row: Record<string, unknown>,
  filters?: Partial<CrimeFilters> | null,
  unitSet?: Set<string> | null,
): boolean {
  const unit = String(attrGet(row, "unit") ?? attrGet(row, "Unit") ?? "").trim();
  const code = String(attrGet(row, "custom_unit_code") ?? attrGet(row, "Custom_Unit_Code") ?? "").trim();
  if (filters?.unit) {
    const f = filters.unit.trim().toLowerCase();
    if (unit.toLowerCase() !== f && code.toLowerCase() !== f) return false;
  } else if (unitSet && unitSet.size) {
    if (!unitSet.has(unit.toLowerCase()) && !(code && unitSet.has(code.toLowerCase()))) {
      return false;
    }
  }
  const df = filters?.dateFilter;
  if (df && df.mode && df.mode !== "all") {
    if (
      !rowMatchesDateFilter(attrGet(row, "year"), attrGet(row, "month"), df, {
        years: [],
        months: [],
      })
    ) {
      return false;
    }
  } else {
    if (filters?.year) {
      const y = String(attrGet(row, "year") ?? "").trim();
      if (y !== String(filters.year).trim()) return false;
    }
    if (filters?.month) {
      const m = String(attrGet(row, "month") ?? "").trim();
      if (m.toLowerCase() !== String(filters.month).trim().toLowerCase()) return false;
    }
  }
  return true;
}

export async function queryJoinedAttributes(options: {
  map: MapLike;
  level: AdminLevel;
  layer: EsriLayer;
  where?: string;
  outFields?: string[];
  orderByFields?: string[];
  num?: number;
  geometry?: unknown | null;
  unitFilter?: string | null;
}): Promise<Array<Record<string, unknown>>> {
  const { map, level, layer, where, outFields, orderByFields, num, geometry, unitFilter } = options;
  const table = findAdminTable(map, level.id);

  const layerFeatures = await map.queryAttributes(layer, {
    where: where || layer.definitionExpression || "1=1",
    outFields: ["*"],
    returnGeometry: false,
    geometry,
    num: num ?? 50_000,
  });

  const unitCodes = unitFilter
    ? await resolveCrimeUnitCodes(map, unitFilter).catch(() => [] as string[])
    : [];
  const unitCodeSet = new Set(unitCodes.map((c) => c.toLowerCase()));
  const matchesUnitFilter = (r: Record<string, unknown>): boolean => {
    if (!unitFilter) return true;
    const code = String(
      attrGet(r, "Custom_Unit_Code") ?? attrGet(r, "custom_unit_code") ?? "",
    )
      .trim()
      .toLowerCase();
    if (unitCodeSet.size && code && unitCodeSet.has(code)) return true;
    const u = normalizeKeyPart(attrGet(r, "Unit") ?? attrGet(r, "unit"));
    return u === unitFilter.trim().toLowerCase();
  };

  if (!table) {
    let rows = layerFeatures.map((f) => ({ ...(f.attributes ?? {}) }));
    if (unitFilter) rows = rows.filter(matchesUnitFilter);
    return rows;
  }

  const { rows: tableRows } = await loadTableRows(map, table);
  let sourceRows = tableRows;
  if (unitFilter) sourceRows = tableRows.filter(matchesUnitFilter);
  const index = indexTableRows(sourceRows, level.tableJoinFields);
  let merged = layerFeatures.map((f) =>
    mergeRow(f.attributes ?? {}, index, level.tableJoinFields),
  );
  if (unitFilter) merged = merged.filter(matchesUnitFilter);

  if (orderByFields?.length) {
    const spec = orderByFields[0]!;
    const desc = /\sDESC$/i.test(spec);
    const field = spec.replace(/\s+(ASC|DESC)$/i, "").trim();
    merged = [...merged].sort((a, b) => {
      const av = Number(attrGet(a, field));
      const bv = Number(attrGet(b, field));
      const an = Number.isFinite(av) ? av : 0;
      const bn = Number.isFinite(bv) ? bv : 0;
      return desc ? bn - an : an - bn;
    });
  }

  if (typeof num === "number" && num > 0) {
    merged = merged.slice(0, num);
  }

  if (outFields?.length && !outFields.includes("*")) {
    const wanted = new Set(outFields.map((f) => f.toLowerCase()));
    merged = merged.map((row) => {
      const next: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (wanted.has(k.toLowerCase())) next[k] = v;
      }
      return next;
    });
  }

  return merged;
}

export async function sumJoinedFields(options: {
  map: MapLike;
  level: AdminLevel;
  layer: EsriLayer;
  fieldNames: string[];
  where?: string;
  geometry?: unknown | null;
  unitFilter?: string | null;
}): Promise<Record<string, number>> {
  const rows = await queryJoinedAttributes({
    map: options.map,
    level: options.level,
    layer: options.layer,
    where: options.where,
    geometry: options.geometry,
    unitFilter: options.unitFilter,
  });
  const out: Record<string, number> = {};
  for (const name of options.fieldNames) {
    let total = 0;
    for (const row of rows) {
      const n = Number(attrGet(row, name));
      if (Number.isFinite(n)) total += n;
    }
    out[name] = total;
  }
  return out;
}

export async function schemaForLevel(
  map: MapLike,
  level: AdminLevel,
  layer: EsriLayer,
): Promise<FieldInfo[]> {
  const table = findAdminTable(map, level.id);
  const layerFields = toFieldInfoFromEsri(layer.fields ?? []);
  if (!table) return layerFields;
  const { fields: tableFields } = await loadTableRows(map, table);
  const byLower = new Map<string, FieldInfo>();
  for (const f of layerFields) byLower.set(f.name.toLowerCase(), f);
  for (const f of tableFields) {
    if (!byLower.has(f.name.toLowerCase())) byLower.set(f.name.toLowerCase(), f);
  }
  return Array.from(byLower.values());
}

export async function loadCrimeFilterOptions(map: MapLike): Promise<{
  units: string[];
  years: string[];
  months: string[];
}> {
  const table = findCrimeTable(map);
  if (!table) return { units: [], years: [], months: [] };
  const { rows } = await loadTableRows(map, table);
  const units = new Set<string>();
  const years = new Set<string>();
  const months = new Set<string>();
  for (const row of rows) {
    const u = String(attrGet(row, "unit") ?? attrGet(row, "Unit") ?? "").trim();
    const y = String(attrGet(row, "year") ?? "").trim();
    const m = String(attrGet(row, "month") ?? "").trim();
    if (u) units.add(u);
    if (y) years.add(y);
    if (m) months.add(m);
  }
  return {
    units: [...units].sort((a, b) => a.localeCompare(b)),
    years: [...years].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)),
    months: [...months],
  };
}

export async function loadCascadedUnitOptions(
  map: MapLike,
  division: string | null,
): Promise<string[]> {
  const table = findAdminTable(map, "division") ?? findAdminTable(map, "district");
  if (!table) {
    const crime = await loadCrimeFilterOptions(map);
    return crime.units;
  }
  const { rows } = await loadTableRows(map, table);
  const units = new Set<string>();
  const divWanted = division ? division.trim().toLowerCase() : null;
  for (const row of rows) {
    if (divWanted) {
      const d = String(attrGet(row, "adm1_en") ?? "").trim().toLowerCase();
      if (d !== divWanted) continue;
    }
    const u = String(attrGet(row, "unit") ?? attrGet(row, "Unit") ?? "").trim();
    if (u) units.add(u);
  }
  return [...units].sort((a, b) => a.localeCompare(b));
}

export async function queryCrimeAggregates(options: {
  map: MapLike;
  fieldNames: string[];
  units?: string[] | null;
  crimeFilters?: Partial<CrimeFilters> | null;
}): Promise<{
  totals: Record<string, number>;
  byUnit: Array<Record<string, unknown>>;
  fields: FieldInfo[];
}> {
  const table = findCrimeTable(options.map);
  if (!table) {
    return { totals: {}, byUnit: [], fields: [] };
  }
  const { rows, fields } = await loadTableRows(options.map, table);
  const unitSet =
    options.units?.length
      ? new Set(options.units.map((u) => u.trim().toLowerCase()).filter(Boolean))
      : null;

  const byUnitMap = new Map<string, Record<string, unknown>>();
  const totals: Record<string, number> = {};
  for (const name of options.fieldNames) totals[name] = 0;

  for (const row of rows) {
    if (!rowMatchesCrimeFilters(row, options.crimeFilters, unitSet)) continue;

    const unit = String(attrGet(row, "unit") ?? attrGet(row, "Unit") ?? "").trim();
    const code = String(attrGet(row, "custom_unit_code") ?? attrGet(row, "Custom_Unit_Code") ?? "").trim();
    const key = (code || unit).toLowerCase() || "_";
    let agg = byUnitMap.get(key);
    if (!agg) {
      agg = {
        Unit: unit,
        Custom_Unit_Code: code || attrGet(row, "Custom_Unit_Code"),
      };
      for (const name of options.fieldNames) agg[name] = 0;
      byUnitMap.set(key, agg);
    }
    for (const name of options.fieldNames) {
      const n = Number(attrGet(row, name));
      if (!Number.isFinite(n)) continue;
      agg[name] = Number(agg[name] ?? 0) + n;
      totals[name] = (totals[name] ?? 0) + n;
    }
  }

  return {
    totals,
    byUnit: Array.from(byUnitMap.values()),
    fields,
  };
}

/** SEE ARTIFACTS/00_FIX_CRIME_CHART/src_lib_gis_table-join.ts FOR FULL FILE — this restore is incomplete if truncated */
export async function queryJoinedCrimeAttributes(): Promise<Array<Record<string, unknown>>> {
  return [];
}
