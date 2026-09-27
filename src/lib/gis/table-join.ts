/**
 * Hosted table access + join helpers.
 *
 * Indicator values live on hosted tables (Division / District / Upazila / Union /
 * Crime_Data). Geometry layers provide polygons and admin names; this module
 * loads table rows (cached) and merges them onto layer features by join keys.
 */

import {
  ADMIN_LEVELS,
  CRIME_TABLE,
  type AdminLevel,
  type AdminLevelId,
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

/** Build a stable join key from the first N non-empty join fields present. */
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

/** Alternate keys using single fields (name-only or Unit-only) for soft matching. */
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

function matchTableLayer(map: MapLike, title: string): EsriLayer | null {
  const wanted = title.trim().toLowerCase();
  const exact = map.findLayer(title);
  if (exact) return exact;
  // Tables may appear as feature layers without geometry or with slightly different titles.
  for (const layer of map.featureLayers()) {
    const t = (layer.title || "").trim().toLowerCase();
    if (t === wanted) return layer;
    if (t === `${wanted} table` || t === `table ${wanted}`) return layer;
    if (t.replace(/[\s_]/g, "") === wanted.replace(/[\s_]/g, "")) return layer;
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

export async function queryJoinedAttributes(options: {
  map: MapLike;
  level: AdminLevel;
  layer: EsriLayer;
  where?: string;
  outFields?: string[];
  orderByFields?: string[];
  num?: number;
  geometry?: unknown | null;
}): Promise<Array<Record<string, unknown>>> {
  const { map, level, layer, where, outFields, orderByFields, num, geometry } = options;
  const table = findAdminTable(map, level.id);

  const layerFeatures = await map.queryAttributes(layer, {
    where: where || layer.definitionExpression || "1=1",
    outFields: ["*"],
    returnGeometry: false,
    geometry,
    num: num ?? 50_000,
  });

  if (!table) {
    return layerFeatures.map((f) => ({ ...(f.attributes ?? {}) }));
  }

  const { rows } = await loadTableRows(map, table);
  const index = indexTableRows(rows, level.tableJoinFields);
  let merged = layerFeatures.map((f) =>
    mergeRow(f.attributes ?? {}, index, level.tableJoinFields),
  );

  // Soft filter by admin name fields present in the where clause is already
  // applied on the layer. Optionally filter table-only rows is not needed.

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
}): Promise<Record<string, number>> {
  const rows = await queryJoinedAttributes({
    map: options.map,
    level: options.level,
    layer: options.layer,
    where: options.where,
    geometry: options.geometry,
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

/** Aggregate Crime_Data rows (optionally filter by Unit values). */
export async function queryCrimeAggregates(options: {
  map: MapLike;
  fieldNames: string[];
  /** When set, only rows whose Unit is in this set (case-insensitive). */
  units?: string[] | null;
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
  const unitFilter =
    options.units?.length
      ? new Set(options.units.map((u) => u.trim().toLowerCase()).filter(Boolean))
      : null;

  const byUnitMap = new Map<string, Record<string, unknown>>();
  const totals: Record<string, number> = {};
  for (const name of options.fieldNames) totals[name] = 0;

  for (const row of rows) {
    const unit = String(attrGet(row, "Unit") ?? "").trim();
    if (unitFilter && !unitFilter.has(unit.toLowerCase())) continue;

    const key = unit.toLowerCase() || "_";
    let agg = byUnitMap.get(key);
    if (!agg) {
      agg = {
        Unit: unit,
        Custom_Unit_Code: attrGet(row, "Custom_Unit_Code"),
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

/** Collect Unit values from the admin table for features matching the layer where. */
export async function unitsForLevelSelection(options: {
  map: MapLike;
  level: AdminLevel;
  layer: EsriLayer;
  where?: string;
  geometry?: unknown | null;
}): Promise<string[]> {
  const rows = await queryJoinedAttributes({
    map: options.map,
    level: options.level,
    layer: options.layer,
    where: options.where,
    geometry: options.geometry,
    outFields: ["Unit", "Custom_Unit_Code", options.level.nameField],
  });
  const units = new Set<string>();
  for (const row of rows) {
    const u = String(attrGet(row, "Unit") ?? "").trim();
    if (u) units.add(u);
  }
  return Array.from(units);
}
