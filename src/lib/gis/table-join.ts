/**
 * Hosted table access + join helpers.
 *
 * Indicator values live on hosted tables (Division / District / Upazila / Union /
 * Crime_Data). Geometry layers provide polygons and admin names; this module
 * loads table rows (cached) and merges them onto layer features by join keys.
 *
 * Crime_Data is aggregated by Unit / Custom_Unit_Code. When year/month filters
 * are set, only matching rows are summed; otherwise all periods are aggregated.
 * Join to geometry prefers Custom_Unit_Code (names differ: DMP vs Dhaka City Corp).
 */

import {
  ADMIN_LEVELS,
  CRIME_TABLE,
  type AdminLevel,
  type AdminLevelId,
  type CrimeFilters,
  sortMonths,
} from "@/config/layers";
import { toFieldInfoFromEsri, type FieldInfo } from "@/lib/gis/fields";
import type { EsriFeature, EsriLayer } from "@/lib/gis/map-controller";

type TableCacheEntry = {
  rows: Array<Record<string, unknown>>;
  fields: FieldInfo[];
  loadedAt: number;
};

const tableCache = new Map<string, TableCacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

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
    const isCode =
      /code$/i.test(field) || field.toLowerCase() === "custom_unit_code";
    const norm = isCode ? normalizeKeyPart(v) : normalizePlaceName(v);
    parts.push(`${field.toLowerCase()}=${norm}`);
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
    const isCode =
      /code$/i.test(field) || field.toLowerCase() === "custom_unit_code";
    const norm = isCode ? normalizeKeyPart(v) : normalizePlaceName(v);
    keys.push(`${field.toLowerCase()}=${norm}`);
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
  return findHostedTable(map, CRIME_TABLE.title);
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
  const unit = String(attrGet(row, "Unit") ?? "").trim();
  const code = String(attrGet(row, "Custom_Unit_Code") ?? "").trim();
  const unitNorm = normalizePlaceName(unit);
  if (filters?.unit) {
    const f = filters.unit.trim().toLowerCase();
    const fNorm = normalizePlaceName(filters.unit);
    if (unit.toLowerCase() !== f && unitNorm !== fNorm && code.toLowerCase() !== f) {
      return false;
    }
  } else if (unitSet && unitSet.size) {
    const hit =
      unitSet.has(unit.toLowerCase()) ||
      unitSet.has(unitNorm) ||
      (code && unitSet.has(code.toLowerCase())) ||
      (code && unitSet.has(code));
    if (!hit) return false;
  }
  if (filters?.year) {
    const y = String(attrGet(row, "year") ?? "").trim();
    if (y !== String(filters.year).trim()) return false;
  }
  if (filters?.month) {
    const m = String(attrGet(row, "month") ?? "").trim();
    if (m.toLowerCase() !== String(filters.month).trim().toLowerCase()) return false;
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

  if (!table) {
    let rows = layerFeatures.map((f) => ({ ...(f.attributes ?? {}) }));
    if (unitFilter) {
      const u = unitFilter.trim().toLowerCase();
      rows = rows.filter((r) => normalizeKeyPart(attrGet(r, "Unit")) === u);
    }
    return rows;
  }

  const { rows: tableRows } = await loadTableRows(map, table);
  let sourceRows = tableRows;
  if (unitFilter) {
    const u = unitFilter.trim().toLowerCase();
    sourceRows = tableRows.filter((r) => normalizeKeyPart(attrGet(r, "Unit")) === u);
  }
  const index = indexTableRows(sourceRows, level.tableJoinFields);
  let merged = layerFeatures.map((f) =>
    mergeRow(f.attributes ?? {}, index, level.tableJoinFields),
  );
  if (unitFilter) {
    const u = unitFilter.trim().toLowerCase();
    merged = merged.filter((r) => normalizeKeyPart(attrGet(r, "Unit")) === u);
  }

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
    const u = String(attrGet(row, "Unit") ?? "").trim();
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
      const d = normalizePlaceName(attrGet(row, "adm1_en"));
      if (d !== normalizePlaceName(divWanted)) continue;
    }
    const u = String(attrGet(row, "Unit") ?? "").trim();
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

    const unit = String(attrGet(row, "Unit") ?? "").trim();
    const code = String(attrGet(row, "Custom_Unit_Code") ?? "").trim();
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

export async function queryJoinedCrimeAttributes(options: {
  map: MapLike;
  level: AdminLevel;
  layer: EsriLayer;
  fieldNames: string[];
  where?: string;
  geometry?: unknown | null;
  crimeFilters?: Partial<CrimeFilters> | null;
  units?: string[] | null;
  orderByFields?: string[];
  num?: number;
}): Promise<Array<Record<string, unknown>>> {
  const crime = await queryCrimeAggregates({
    map: options.map,
    fieldNames: options.fieldNames,
    units: options.units,
    crimeFilters: options.crimeFilters,
  });

  const byCode = new Map<string, Record<string, unknown>>();
  const byUnitName = new Map<string, Record<string, unknown>>();
  for (const row of crime.byUnit) {
    const code = String(row.Custom_Unit_Code ?? "").trim();
    const u = String(row.Unit ?? "").trim();
    if (code) byCode.set(code.toLowerCase(), row);
    if (u) {
      byUnitName.set(u.toLowerCase(), row);
      const uNorm = normalizePlaceName(u);
      if (uNorm) byUnitName.set(uNorm, row);
    }
  }

  const codesByAdminName = new Map<string, string[]>();
  const unitsByAdminName = new Map<string, string[]>();

  const STATIC_DIVISION_CODES: Record<string, string[]> = {
    barisal: ["10", "11"],
    dhaka: ["30", "31", "32"],
    chittagong: ["20", "21"],
    khulna: ["40", "41"],
    rajshahi: ["50", "51"],
    rangpur: ["55", "56"],
    mymensingh: ["45"],
    sylhet: ["60", "61"],
  };
  if (options.level.id === "division") {
    for (const [name, codes] of Object.entries(STATIC_DIVISION_CODES)) {
      codesByAdminName.set(name, [...codes]);
    }
  }

  try {
    const adminTable = findAdminTable(options.map, options.level.id);
    if (adminTable) {
      const { rows: adminRows } = await loadTableRows(options.map, adminTable);
      for (const row of adminRows) {
        const rawName = String(attrGet(row, options.level.nameField) ?? "").trim();
        const name = normalizePlaceName(rawName);
        if (!name) continue;
        const code = String(
          attrGet(row, "Custom_Unit_Code") ?? attrGet(row, "custom_unit_code") ?? "",
        ).trim();
        const unit = String(attrGet(row, "Unit") ?? "").trim();
        const nameKeys = Array.from(
          new Set([name, rawName.toLowerCase(), normalizePlaceName(rawName)].filter(Boolean)),
        );
        for (const nk of nameKeys) {
          if (code) {
            const list = codesByAdminName.get(nk) ?? [];
            if (!list.includes(code)) list.push(code);
            codesByAdminName.set(nk, list);
          }
          if (unit) {
            const list = unitsByAdminName.get(nk) ?? [];
            if (!list.includes(unit)) list.push(unit);
            unitsByAdminName.set(nk, list);
          }
        }
      }
    }
  } catch {
    /* admin table optional */
  }

  const sumCrimeForCodes = (codes: string[]): Record<string, number> | null => {
    const sums: Record<string, number> = {};
    for (const name of options.fieldNames) sums[name] = 0;
    let any = false;
    for (const c of codes) {
      const row = byCode.get(String(c).trim().toLowerCase());
      if (!row) continue;
      any = true;
      for (const name of options.fieldNames) {
        const n = Number(attrGet(row, name));
        if (Number.isFinite(n)) sums[name] += n;
      }
    }
    return any ? sums : null;
  };

  const sumCrimeForUnits = (unitNames: string[]): Record<string, number> | null => {
    const sums: Record<string, number> = {};
    for (const name of options.fieldNames) sums[name] = 0;
    let any = false;
    for (const u of unitNames) {
      const nk = u.toLowerCase();
      const row = byUnitName.get(nk) || byUnitName.get(normalizePlaceName(u));
      if (!row) continue;
      any = true;
      for (const name of options.fieldNames) {
        const n = Number(attrGet(row, name));
        if (Number.isFinite(n)) sums[name] += n;
      }
    }
    return any ? sums : null;
  };

  // Use "*" only. Division layers lack adm2/3/4; requesting missing fields
  // causes ArcGIS 500 → "Symbology apply failed".
  const layerFeatures = await options.map.queryAttributes(options.layer, {
    where: options.where || options.layer.definitionExpression || "1=1",
    outFields: ["*"],
    returnGeometry: false,
    geometry: options.geometry,
    num: 50_000,
  });

  type AdminBucket = {
    adminNameRaw: string;
    attrs: Record<string, unknown>;
    codes: Set<string>;
    units: Set<string>;
  };
  const buckets = new Map<string, AdminBucket>();
  for (const f of layerFeatures) {
    const attrs = { ...(f.attributes ?? {}) };
    const adminNameRaw = String(attrGet(attrs, options.level.nameField) ?? "").trim();
    const adminName = normalizePlaceName(adminNameRaw) || `_oid_${buckets.size}`;
    const featCode = String(attrGet(attrs, "Custom_Unit_Code") ?? "").trim();
    const featUnit = String(attrGet(attrs, "Unit") ?? "").trim();
    let bucket = buckets.get(adminName);
    if (!bucket) {
      bucket = { adminNameRaw, attrs, codes: new Set(), units: new Set() };
      buckets.set(adminName, bucket);
    }
    if (featCode) bucket.codes.add(featCode);
    if (featUnit) bucket.units.add(featUnit);
  }

  let merged: Array<Record<string, unknown>> = [];
  for (const [adminName, bucket] of buckets) {
    let hit: Record<string, number> | null = null;

    if (bucket.codes.size) {
      hit = sumCrimeForCodes(Array.from(bucket.codes));
    }
    if (!hit && adminName) {
      const codes = [
        ...(codesByAdminName.get(adminName) ?? []),
        ...(codesByAdminName.get(bucket.adminNameRaw.toLowerCase()) ?? []),
      ];
      const uniq = Array.from(new Set(codes));
      if (uniq.length) hit = sumCrimeForCodes(uniq);
    }
    if (!hit && bucket.units.size) {
      hit = sumCrimeForUnits(Array.from(bucket.units));
    }
    if (!hit && adminName) {
      const units = unitsByAdminName.get(adminName) ?? [];
      if (units.length) hit = sumCrimeForUnits(units);
    }

    const next: Record<string, unknown> = { ...bucket.attrs };
    if (bucket.adminNameRaw) {
      next[options.level.nameField] = bucket.adminNameRaw;
    }
    for (const name of options.fieldNames) {
      if (hit) {
        const n = Number(hit[name]);
        next[name] = Number.isFinite(n) ? n : 0;
      } else {
        next[name] = 0;
      }
    }
    merged.push(next);
  }

  if (options.crimeFilters?.unit) {
    const u = options.crimeFilters.unit.trim().toLowerCase();
    const uNorm = normalizePlaceName(options.crimeFilters.unit);
    merged = merged.filter((r) => {
      const unit = normalizeKeyPart(attrGet(r, "Unit"));
      const unitN = normalizePlaceName(attrGet(r, "Unit"));
      const code = normalizeKeyPart(attrGet(r, "Custom_Unit_Code"));
      return unit === u || unitN === uNorm || code === u;
    });
  }

  if (options.orderByFields?.length) {
    const spec = options.orderByFields[0]!;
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

  if (typeof options.num === "number" && options.num > 0) {
    merged = merged.slice(0, options.num);
  }

  return merged;
}

export async function unitsForLevelSelection(options: {
  map: MapLike;
  level: AdminLevel;
  layer: EsriLayer;
  where?: string;
  geometry?: unknown | null;
}): Promise<string[]> {
  const layerFeatures = await options.map.queryAttributes(options.layer, {
    where: options.where || options.layer.definitionExpression || "1=1",
    outFields: ["*"],
    returnGeometry: false,
    geometry: options.geometry,
    num: 50_000,
  });
  const units = new Set<string>();
  for (const f of layerFeatures) {
    const row = f.attributes ?? {};
    const u = String(attrGet(row, "Unit") ?? "").trim();
    const code = String(attrGet(row, "Custom_Unit_Code") ?? "").trim();
    if (u) {
      units.add(u);
      units.add(normalizePlaceName(u));
    }
    if (code) {
      units.add(code);
      units.add(code.toLowerCase());
    }
  }
  return Array.from(units);
}

export type CrimeTrendPoint = {
  /** year number as string, or month name */
  period: string;
  /** field id → summed value */
  values: Record<string, number>;
};

/**
 * Build yearly and monthly trend series for selected crime fields.
 * - yearly: sum across months for each year (respects unit/month filters)
 * - monthly: sum across years for each month (respects unit/year filters)
 *   → "aggregated all year" when year filter is empty
 */
export async function queryCrimeTrends(options: {
  map: MapLike;
  fieldNames: string[];
  crimeFilters?: Partial<CrimeFilters> | null;
  units?: string[] | null;
}): Promise<{ yearly: CrimeTrendPoint[]; monthly: CrimeTrendPoint[] }> {
  const table = findCrimeTable(options.map);
  if (!table || !options.fieldNames.length) {
    return { yearly: [], monthly: [] };
  }
  const { rows } = await loadTableRows(options.map, table);
  const unitSet =
    options.units?.length
      ? new Set(options.units.map((u) => u.trim().toLowerCase()).filter(Boolean))
      : null;

  // Yearly: ignore month filter so full-year series is visible when only year is unset;
  // still apply unit filter. When a specific year is selected, yearly chart still shows all years
  // but monthly is scoped to that year via rowMatchesCrimeFilters.
  const byYear = new Map<string, Record<string, number>>();
  const byMonth = new Map<string, Record<string, number>>();

  for (const row of rows) {
    if (!rowMatchesCrimeFilters(row, options.crimeFilters, unitSet)) continue;

    const y = String(attrGet(row, "year") ?? "").trim();
    const m = String(attrGet(row, "month") ?? "").trim();

    if (y) {
      let bag = byYear.get(y);
      if (!bag) {
        bag = Object.fromEntries(options.fieldNames.map((f) => [f, 0]));
        byYear.set(y, bag);
      }
      for (const name of options.fieldNames) {
        const n = Number(attrGet(row, name));
        if (Number.isFinite(n)) bag[name] = (bag[name] ?? 0) + n;
      }
    }
    if (m) {
      let bag = byMonth.get(m);
      if (!bag) {
        bag = Object.fromEntries(options.fieldNames.map((f) => [f, 0]));
        byMonth.set(m, bag);
      }
      for (const name of options.fieldNames) {
        const n = Number(attrGet(row, name));
        if (Number.isFinite(n)) bag[name] = (bag[name] ?? 0) + n;
      }
    }
  }

  const yearly: CrimeTrendPoint[] = [...byYear.entries()]
    .sort((a, b) => Number(a[0]) - Number(b[0]) || a[0].localeCompare(b[0]))
    .map(([period, values]) => ({ period, values }));

  const monthly: CrimeTrendPoint[] = sortMonths([...byMonth.keys()]).map((period) => ({
    period,
    values: byMonth.get(period) ?? {},
  }));

  return { yearly, monthly };
}
