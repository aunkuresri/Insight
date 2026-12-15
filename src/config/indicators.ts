/**
 * Indicator catalog for attributes published directly on the hosted feature layers.
 */

export type IndicatorField = {
  id: string;
  label: string;
};

export type IndicatorGroup = {
  id: string;
  label: string;
  description: string;
  fields: IndicatorField[];
};

/** Composition chart definition for the analytics panel. */
export type CompositionChartDef = {
  id: string;
  title: string;
  description?: string;
  /** pie = donut of field shares; compare = side-by-side bars of two totals */
  type: "pie" | "compare";
  fieldIds: string[];
};

export const INDICATOR_GROUPS: IndicatorGroup[] = [
  {
    id: "Demography",
    label: "Demography",
    description: "Population structure and demographic characteristics",
    fields: [
      { id: "population", label: "Population" },
      { id: "male_population", label: "Male Population" },
      { id: "female_population", label: "Female Population" },
      { id: "age_0_14", label: "Age 0–14" },
      { id: "age_15_34", label: "Age 15–34" },
      { id: "age_35_64", label: "Age 35–64" },
      { id: "age_65_plus", label: "Age 65 and Over" },
      { id: "floating_population", label: "Floating Population" },
      { id: "muslim_population", label: "Muslim Population" },
      { id: "hindu_population", label: "Hindu Population" },
      { id: "other_religion_population", label: "Other Religion Population" },
      { id: "total_population", label: "Total Population (Alternative Field)" },
      { id: "pop", label: "Population (POP)" },
      { id: "married_women_15_49", label: "Married Women Aged 15–49" },
      { id: "sex_ratio", label: "Sex Ratio" },
      { id: "married_women_rate", label: "Married Women Rate" },
    ],
  },
  {
    id: "Socio-Economic",
    label: "Socio-Economic",
    description: "Households, employment, literacy and socio-economic indicators",
    fields: [
      { id: "total_households", label: "Total Households" },
      { id: "pucca_households", label: "Pucca Households" },
      { id: "semi_pucca_households", label: "Semi-Pucca Households" },
      { id: "kutcha_jhupri_households", label: "Kutcha/Jhupri Households" },
      { id: "employed_youth", label: "Employed Youth" },
      { id: "household_work_youth", label: "Youth Engaged in Household Work" },
      { id: "looking_for_job_youth", label: "Youth Looking for Work" },
      { id: "not_working_youth", label: "Youth Not Working" },
      { id: "agriculture_employment", label: "Agricultural Employment" },
      { id: "industry_employment", label: "Industrial Employment" },
      { id: "service_employment", label: "Service-Sector Employment" },
      { id: "internet_users_youth", label: "Youth Internet Users" },
      { id: "household_size", label: "Average Household Size" },
      { id: "dependency_ratio", label: "Dependency Ratio" },
      { id: "mobile_phone_5plus_pct", label: "Mobile Phone Access (Age 5+)" },
      { id: "mobile_phone_15plus_pct", label: "Mobile Phone Access (Age 15+)" },
      { id: "internet_user_5plus_pct", label: "Internet Users (Age 5+)" },
      { id: "internet_user_15plus_pct", label: "Internet Users (Age 15+)" },
      { id: "fin_account_15plus_pct", label: "Financial Account Ownership (Age 15+)" },
      { id: "mobile_banking_15plus_pct", label: "Mobile Banking Use (Age 15+)" },
      { id: "electricity_coverage_pct", label: "Electricity Coverage" },
      { id: "digital_gap_pct", label: "Digital Access Gap" },
      { id: "unbanked_15plus_pct", label: "Unbanked Population (Age 15+)" },
      { id: "poverty", label: "Poverty" },
    ],
  },
  {
    id: "Literacy",
    label: "Literacy",
    description: "Literacy, illiteracy and gender gaps across age groups",
    fields: [
      { id: "lit5_total", label: "Literate Population (Age 5+)" },
      { id: "lit5_male", label: "Literate Males (Age 5+)" },
      { id: "lit5_female", label: "Literate Females (Age 5+)" },
      { id: "lit7_total", label: "Literate Population (Age 7+)" },
      { id: "lit7_male", label: "Literate Males (Age 7+)" },
      { id: "lit7_female", label: "Literate Females (Age 7+)" },
      { id: "lit15_total", label: "Literate Population (Age 15+)" },
      { id: "lit15_male", label: "Literate Males (Age 15+)" },
      { id: "lit15_female", label: "Literate Females (Age 15+)" },
      { id: "lit15_gender_gap", label: "Literacy Gender Gap (Age 15+)" },
      { id: "lit5_gender_gap", label: "Literacy Gender Gap (Age 5+)" },
      { id: "illiteracy_15plus_pct", label: "Illiteracy Rate (Age 15+)" },
    ],
  },
  {
    id: "Point of Interest",
    label: "Point of Interest",
    description: "Education, amenities and other points of interest",
    fields: [
      { id: "kindergarten", label: "Kindergartens" },
      { id: "school", label: "Schools" },
      { id: "madrasha", label: "Madrasas" },
      { id: "college", label: "Colleges" },
      { id: "university", label: "Universities" },
      { id: "total_educational", label: "Total Educational Institutions" },
      { id: "market", label: "Markets" },
      { id: "bank", label: "Banks" },
      { id: "fitness_centre", label: "Fitness Centres" },
      { id: "park", label: "Parks" },
      { id: "graveyard", label: "Cemeteries" },
      { id: "hotel", label: "Hotels" },
      { id: "restaurant", label: "Restaurants" },
    ],
  },
  {
    id: "Incident",
    label: "Incident",
    description: "Incident counts and reported impacts",
    fields: [
      { id: "crime", label: "Crime" },
      { id: "judgmental", label: "Judgmental Incidents" },
      { id: "resilience", label: "Resilience Incidents" },
      { id: "total_crime", label: "Total Crime Incidents" },
      { id: "dominant_crime", label: "Dominant Crime" },
      { id: "total_death", label: "Total Deaths" },
      { id: "total_injured", label: "Total Injured" },
    ],
  },
  {
    id: "Transport & Mobility",
    label: "Transport & Mobility",
    description: "Transport facilities and mobility services",
    fields: [
      { id: "bus_stop", label: "Bus Stops" },
      { id: "ferry_terminal", label: "Ferry Terminals" },
      { id: "railway_station", label: "Railway Stations" },
      { id: "car_rental", label: "Car Rental Services" },
      { id: "car_wash", label: "Car Washes" },
    ],
  },
  {
    id: "Cultural",
    label: "Cultural",
    description: "Cultural facilities and venues",
    fields: [
      { id: "cultural_center", label: "Cultural Centres" },
    ],
  },
  {
    id: "Public Services & Safety",
    label: "Public Services & Safety",
    description: "Health, emergency response and public services",
    fields: [
      { id: "healthcare", label: "Healthcare Facilities" },
      { id: "pharmacy", label: "Pharmacies" },
      { id: "police_station", label: "Police Stations" },
      { id: "fire_station", label: "Fire Stations" },
      { id: "toilet", label: "Public Toilets" },
    ],
  },
  {
    id: "Religious",
    label: "Religious",
    description: "Religious sites by community",
    fields: [
      { id: "buddhist", label: "Buddhist Religious Sites" },
      { id: "christian", label: "Christian Religious Sites" },
      { id: "hindu", label: "Hindu Religious Sites" },
      { id: "muslim", label: "Muslim Religious Sites" },
    ],
  },
  {
    id: "Settlement Pattern",
    label: "Settlement Pattern",
    description: "Types of settlements and localities",
    fields: [
      { id: "city", label: "Cities" },
      { id: "town", label: "Towns" },
      { id: "suburb", label: "Suburbs" },
      { id: "village", label: "Villages" },
      { id: "hamlet", label: "Hamlets" },
      { id: "farm", label: "Farms" },
      { id: "locality", label: "Localities" },
    ],
  },
];

/**
 * Ordered KPI cards for the analytics panel (left → right, top → bottom in a 2-col grid).
 * Falls back to the first fields of the group when a group is not listed.
 */
export const KPI_FIELDS_BY_GROUP: Record<string, string[]> = {
  Incident: ["crime", "judgmental", "resilience", "total_death", "total_injured", "total_crime"],
  Demography: ["population", "floating_population", "male_population", "female_population", "age_0_14", "age_15_34"],
  "Socio-Economic": ["total_households", "internet_users_youth", "pucca_households", "kutcha_jhupri_households", "employed_youth", "not_working_youth"],
  Literacy: ["lit15_total", "lit15_male", "lit15_female", "lit15_gender_gap", "illiteracy_15plus_pct"],
  "Point of Interest": ["kindergarten", "school", "madrasha", "college", "university", "market"],
  "Transport & Mobility": ["bus_stop", "ferry_terminal", "railway_station", "car_rental", "car_wash"],
  Cultural: ["cultural_center"],
  "Public Services & Safety": ["healthcare", "pharmacy", "police_station", "fire_station", "toilet"],
  Religious: ["buddhist", "christian", "hindu", "muslim"],
  "Settlement Pattern": ["city", "town", "suburb", "village", "hamlet", "farm"],
};

/**
 * Per-group composition charts shown in the analytics panel.
 * Field ids must match the catalog; missing runtime values are skipped.
 */
export const COMPOSITION_CHARTS: Record<string, CompositionChartDef[]> = {
  Incident: [
    { id: "incident-type", title: "Incident type", description: "Crime, resilience and judgmental", type: "pie", fieldIds: ["crime", "resilience", "judgmental"] },
    { id: "incident-impact", title: "Impact", description: "Injured and death", type: "pie", fieldIds: ["total_injured", "total_death"] },
  ],
  Demography: [
    { id: "demo-sex", title: "Male / Female", description: "Sex composition", type: "pie", fieldIds: ["male_population", "female_population"] },
    { id: "demo-age", title: "Age group", description: "Population by age band", type: "pie", fieldIds: ["age_0_14", "age_15_34", "age_35_64", "age_65_plus"] },
    { id: "demo-religion", title: "Religion", description: "Religious composition", type: "pie", fieldIds: ["muslim_population", "hindu_population", "other_religion_population"] },
    { id: "demo-floating", title: "Floating vs total population", description: "Comparison of floating population and total population", type: "compare", fieldIds: ["floating_population", "population"] },
  ],
  "Socio-Economic": [
    { id: "socio-household", title: "Household type", description: "Pucca, semi-pucca and kutcha/jhupri", type: "pie", fieldIds: ["pucca_households", "semi_pucca_households", "kutcha_jhupri_households"] },
    { id: "socio-youth-work", title: "Youth work status", description: "Employment and activity among youth", type: "pie", fieldIds: ["employed_youth", "household_work_youth", "looking_for_job_youth", "not_working_youth"] },
    { id: "socio-sector", title: "Employment sector", description: "Agriculture, industry and services", type: "pie", fieldIds: ["agriculture_employment", "industry_employment", "service_employment"] },
    { id: "socio-internet", title: "Internet users vs total population", description: "Youth internet users compared with population", type: "compare", fieldIds: ["internet_users_youth", "population"] },
  ],
  "Point of Interest": [
    { id: "poi-education", title: "Educational institutions", description: "Kindergarten through university", type: "pie", fieldIds: ["kindergarten", "school", "madrasha", "college", "university"] },
  ],
};

export const KPI_FIELDS: IndicatorField[] = [
  { id: "total_crime", label: "Total Crime Incidents" },
  { id: "crime", label: "Crime" },
  { id: "total_death", label: "Total Deaths" },
  { id: "total_injured", label: "Total Injured" },
  { id: "population", label: "Population" },
];

export function getIndicatorGroup(id: string): IndicatorGroup | undefined {
  return INDICATOR_GROUPS.find((g) => g.id === id);
}

export function getIndicatorField(id: string): IndicatorField | undefined {
  for (const group of INDICATOR_GROUPS) {
    const field = group.fields.find((f) => f.id === id);
    if (field) return field;
  }
  return undefined;
}

export function labelForField(id: string): string {
  return getIndicatorField(id)?.label ?? id.replaceAll("_", " ");
}

export function fieldsForGroups(groupIds: string[]): IndicatorField[] {
  const seen = new Set<string>();
  const result: IndicatorField[] = [];
  for (const groupId of groupIds) {
    const group = getIndicatorGroup(groupId);
    if (!group) continue;
    for (const field of group.fields) {
      if (seen.has(field.id)) continue;
      seen.add(field.id);
      result.push(field);
    }
  }
  return result;
}

export function allIndicatorFields(): IndicatorField[] {
  return fieldsForGroups(INDICATOR_GROUPS.map((g) => g.id));
}

export function compositionChartsForGroup(groupId: string): CompositionChartDef[] {
  return COMPOSITION_CHARTS[groupId] ?? [];
}

/** KPI field defs for a group, in display order. */
export function kpiFieldsForGroup(groupId: string): IndicatorField[] {
  const ids = KPI_FIELDS_BY_GROUP[groupId];
  if (ids?.length) {
    return ids
      .map((id) => getIndicatorField(id))
      .filter((f): f is IndicatorField => Boolean(f));
  }
  return (getIndicatorGroup(groupId)?.fields ?? []).slice(0, 6);
}


/** Resolve the five persistent KPI slots without showing any indicator twice. */
export function uniqueKpiDisplayIds(
  boundaryFields: string[],
  chartFields: string[],
): string[] {
  const defaults = ["crime", "judgmental", "resilience", "total_death", "total_injured"];
  const requested = [
    ...boundaryFields.slice(0, 2),
    ...chartFields.slice(0, 3),
  ].filter((id) => Boolean(id && id.trim()));
  const used = new Set<string>();
  const result: string[] = [];

  // Applied fields always take priority; defaults fill only the remaining slots.
  for (const id of [...requested, ...defaults, ...allIndicatorFields().map((field) => field.id)]) {
    const key = id.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    result.push(id);
    if (result.length === 5) break;
  }

  return result;
}
