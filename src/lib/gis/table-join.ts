/**
 * Feature-layer attribute queries.
 * Indicator values are read directly from the hosted feature layers; no external
 * crime/admin hosted tables or Unit/Custom_Unit_Code joins are used.
 */
import { type AdminLevel } from "@/config/layers";
import { toFieldInfoFromEsri, type FieldInfo } from "@/lib/gis/fields";
import type { EsriFeature, EsriLayer } from "@/lib/gis/map-controller";

export type MapLike = {
  queryAttributes: (layer: EsriLayer, options?: {
    where?: string; outFields?: string[]; orderByFields?: string[]; num?: number;
    returnGeometry?: boolean; returnDistinctValues?: boolean; geometry?: unknown | null;
  }) => Promise<EsriFeature[]>;
};

function attrGet(attrs: Record<string, unknown>, field: string): unknown {
  if (field in attrs) return attrs[field];
  const match = Object.keys(attrs).find((key) => key.toLowerCase() === field.toLowerCase());
  return match ? attrs[match] : undefined;
}

export async function queryJoinedAttributes(options: {
  map: MapLike; level: AdminLevel; layer: EsriLayer; where?: string; outFields?: string[];
  orderByFields?: string[]; num?: number; geometry?: unknown | null;
}): Promise<Array<Record<string, unknown>>> {
  const { map, layer, where, outFields, orderByFields, num, geometry } = options;
  const features = await map.queryAttributes(layer, {
    where: where || layer.definitionExpression || "1=1",
    outFields: ["*"], returnGeometry: false, geometry, num: num ?? 50_000,
  });
  let rows = features.map((feature) => ({ ...(feature.attributes ?? {}) }));
  if (orderByFields?.length) {
    const spec = orderByFields[0]!;
    const desc = /\sDESC$/i.test(spec);
    const field = spec.replace(/\s+(ASC|DESC)$/i, "").trim();
    rows = [...rows].sort((a, b) => {
      const av = Number(attrGet(a, field)); const bv = Number(attrGet(b, field));
      const an = Number.isFinite(av) ? av : 0; const bn = Number.isFinite(bv) ? bv : 0;
      return desc ? bn - an : an - bn;
    });
  }
  if (typeof num === "number" && num > 0) rows = rows.slice(0, num);
  if (outFields?.length && !outFields.includes("*")) {
    const wanted = new Set(outFields.map((field) => field.toLowerCase()));
    rows = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => wanted.has(key.toLowerCase()))));
  }
  return rows;
}

export async function sumJoinedFields(options: {
  map: MapLike; level: AdminLevel; layer: EsriLayer; fieldNames: string[];
  where?: string; geometry?: unknown | null;
}): Promise<Record<string, number>> {
  const rows = await queryJoinedAttributes(options);
  const totals: Record<string, number> = {};
  for (const field of options.fieldNames) {
    totals[field] = rows.reduce((sum, row) => {
      const value = Number(attrGet(row, field));
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0);
  }
  return totals;
}

export async function schemaForLevel(_map: MapLike, _level: AdminLevel, layer: EsriLayer): Promise<FieldInfo[]> {
  return toFieldInfoFromEsri(layer.fields ?? []);
}
