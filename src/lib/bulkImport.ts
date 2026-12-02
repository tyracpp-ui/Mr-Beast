import { normalizeBusinessCategory } from './categories';
import { DEMO_DATA_SOURCE_MARKER } from './demo';
import { hasValidCoordinates } from './location';
import { isOpenStreetMapSourceLike } from './osmSafety';
import { slugifyBusinessName } from './queue';

export const BULK_IMPORT_TEMPLATE_HEADERS = [
  'name',
  'category',
  'subcategory',
  'address',
  'locality',
  'ward',
  'city',
  'lat',
  'lng',
  'opening_hours',
  'public_phone',
  'verification_status',
  'data_source',
  'booking_enabled',
  'is_demo',
  'services',
  'counters',
  'products',
] as const;

export const LOCALITY_IMPORT_TEMPLATE_HEADERS = [
  'name',
  'slug',
  'ward',
  'city',
  'lat',
  'lng',
  'data_source',
] as const;

export const SAMPLE_BUSINESS_CSV_TEMPLATE = `${BULK_IMPORT_TEMPLATE_HEADERS.join(',')}\n`;

export const SAMPLE_LOCALITIES_CSV_TEMPLATE = [
  LOCALITY_IMPORT_TEMPLATE_HEADERS.join(','),
  'MP Nagar,mp-nagar,45,Bhopal,23.2332,77.4343,bhopal_official_ward_reference',
  'Arera Colony,arera-colony,46,Bhopal,23.2167,77.4340,bhopal_official_ward_reference',
  'New Market,new-market,31,Bhopal,23.2348,77.4017,bhopal_official_ward_reference',
  'Kolar Road,kolar-road,80,Bhopal,23.1755,77.4184,bhopal_official_ward_reference',
  'Indrapuri,indrapuri,62,Bhopal,23.2494,77.4622,bhopal_official_ward_reference',
  'TT Nagar,tt-nagar,30,Bhopal,23.2371,77.3997,bhopal_official_ward_reference',
  'Shahpura,shahpura,49,Bhopal,23.1973,77.4256,bhopal_official_ward_reference',
  'Bairagarh,bairagarh,4,Bhopal,23.2712,77.3358,bhopal_official_ward_reference',
].join('\n');

export const SAMPLE_BUSINESS_JSON_TEMPLATE = JSON.stringify(
  {
    dataset_name: 'bhopal_verified_businesses_template',
    note: 'Replace with verified Bhopal business records before importing. Do not import unverified placeholder shops as real businesses.',
    businesses: [
      {
        name: 'Example Verified Clinic (Replace Before Import)',
        category: 'healthcare',
        subcategory: 'General Clinic',
        address: 'Zone II, MP Nagar',
        locality: 'MP Nagar',
        ward: '45',
        city: 'Bhopal',
        lat: 23.2332,
        lng: 77.4343,
        opening_hours: 'Mon-Sat 09:00-20:00',
        public_phone: '+91-755-0000000',
        verification_status: 'pending_review',
        data_source: 'bhopal_partner_submission_2026',
        booking_enabled: false,
        is_demo: false,
        services: [
          {
            name: 'General Consultation',
            estimated_duration_min: 12,
            price: 300,
            description: 'Routine OPD checkup',
          },
        ],
        counters: [{ name: 'Reception Desk 1', counter_number: '1' }],
        products: [{ name: 'Digital Thermometer', price: 240, in_stock: true }],
      },
    ],
  },
  null,
  2
);

export const SAMPLE_DEMO_DATASET_JSON_TEMPLATE = JSON.stringify(
  {
    dataset_name: 'smartq_bhopal_demo_sandbox',
    is_demo: true,
    note: 'Clearly labelled SmartQ Demo Sandbox listings for MP Nagar & Arera Colony, Bhopal. Marked is_demo=true and data_source=smartq_demo_sandbox.',
    businesses: [
      {
        name: '[Demo] SmartQ Care Clinic & Pharmacy — MP Nagar',
        category: 'healthcare',
        subcategory: 'Demo Clinic & Pharmacy Sandbox',
        address: 'Plot 14, Zone II, MP Nagar (Demo Sandbox)',
        locality: 'MP Nagar',
        ward: '45',
        city: 'Bhopal',
        lat: 23.2332,
        lng: 77.4343,
        opening_hours: 'Mon-Sat 09:00-20:00 (Demo Sandbox)',
        public_phone: '+91-00000-00000',
        verification_status: 'demo_sandbox',
        data_source: DEMO_DATA_SOURCE_MARKER,
        booking_enabled: true,
        is_demo: true,
        services: [
          {
            name: 'General OPD Consultation (Demo)',
            estimated_duration_min: 12,
            price: 300,
            description: 'Demo sandbox consultation service',
          },
          {
            name: 'Blood Sample & Diagnostics (Demo)',
            estimated_duration_min: 8,
            price: 250,
            description: 'Demo diagnostic counter',
          },
          {
            name: 'Pharmacy Express Pickup (Demo)',
            estimated_duration_min: 5,
            price: 0,
            description: 'Demo prescription pickup',
          },
        ],
        counters: [
          { name: 'Desk 1 — OPD & Priority', counter_number: '1' },
          { name: 'Desk 2 — Diagnostics & Rx', counter_number: '2' },
        ],
        products: [
          { name: '[Demo] Digital Thermometer', price: 240, in_stock: true },
          { name: '[Demo] First-Aid Travel Kit', price: 399, in_stock: true },
          { name: '[Demo] Electrolyte Hydration Pack (10x)', price: 180, in_stock: true },
          { name: '[Demo] N95 Protective Masks (Pack of 5)', price: 295, in_stock: true },
        ],
      },
      {
        name: '[Demo] SmartQ Fresh Mart — Arera Colony',
        category: 'shopping',
        subcategory: 'Demo Grocery & Pickup Sandbox',
        address: 'E-4 Market, Arera Colony (Demo Sandbox)',
        locality: 'Arera Colony',
        ward: '46',
        city: 'Bhopal',
        lat: 23.2167,
        lng: 77.434,
        opening_hours: 'Daily 08:00-21:00 (Demo Sandbox)',
        public_phone: '+91-00000-00001',
        verification_status: 'demo_sandbox',
        data_source: DEMO_DATA_SOURCE_MARKER,
        booking_enabled: true,
        is_demo: true,
        services: [
          {
            name: 'Express Grocery Pickup Counter (Demo)',
            estimated_duration_min: 5,
            price: 0,
            description: 'Pre-packed pickup token',
          },
        ],
        counters: [{ name: 'Pickup Counter 1', counter_number: '1' }],
        products: [
          { name: '[Demo] Organic Sharbati Wheat Flour 5kg', price: 340, in_stock: true },
          { name: '[Demo] Cold-Pressed Mustard Oil 1L', price: 220, in_stock: true },
        ],
      },
    ],
  },
  null,
  2
);

export type ImportRowStatus = 'ready' | 'duplicate' | 'invalid';

export interface ImportServiceSeed {
  name: string;
  estimated_duration_min: number;
  price: number | null;
  description: string | null;
}

export interface ImportCounterSeed {
  name: string;
  counter_number: string | null;
}

export interface ImportProductSeed {
  name: string;
  price: number;
  in_stock: boolean;
}

export function isOpenStreetMapSource(row: {
  data_source?: string | null;
  verification_status?: string | null;
  source?: unknown;
  provider?: unknown;
  dataset?: unknown;
  origin?: unknown;
  osm_id?: unknown;
  osm_type?: unknown;
}): boolean {
  return isOpenStreetMapSourceLike(row);
}

export interface ParsedImportRow {
  rowNumber: number;
  rawName: string;
  rawCategory: string;
  name: string;
  slug: string;
  category: string;
  subcategory: string | null;
  address: string | null;
  locality: string | null;
  ward: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  opening_hours: string | null;
  public_phone: string | null;
  verification_status: string | null;
  data_source: string;
  booking_enabled: boolean | null;
  is_demo: boolean;
  is_osm: boolean;
  services: ImportServiceSeed[];
  counters: ImportCounterSeed[];
  products: ImportProductSeed[];
  existingBusinessId?: string | null;
  validationStatus: ImportRowStatus;
  reason: string | null;
}

export interface ParsedLocalityImportRow {
  rowNumber: number;
  rawName: string;
  name: string;
  slug: string;
  ward: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  data_source: string;
  validationStatus: ImportRowStatus;
  reason: string | null;
}

export interface ExistingBusinessSignature {
  id?: string;
  name: string;
  locality: string | null;
  slug: string | null;
}

export interface ExistingLocalitySignature {
  id?: string;
  slug: string;
  name: string;
  city: string;
}

export interface FailedImportRowReport {
  rowNumber: number;
  name: string;
  category: string;
  locality: string;
  errorReason: string;
}

export function buildDuplicateKey(name: string, locality: string | null | undefined): string {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const l = (locality ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${n}||${l}`;
}

export function buildLocalityDuplicateKey(name: string, city: string | null | undefined): string {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ');
  const c = (city ?? 'Bhopal').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${n}||${c}`;
}

/**
 * RFC-4180 compliant CSV parser that handles quoted fields, embedded commas,
 * escaped quotes (""), and CRLF/LF line endings.
 */
export function parseCsvRecords(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const cleanText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function parseOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseOptionalBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes') return true;
    if (v === 'false' || v === '0' || v === 'no') return false;
  }
  return null;
}

function readField(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return '';
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function parseStructuredList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return trimmed
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return [];
}

function parseServicesField(raw: unknown): { items: ImportServiceSeed[]; error: string | null } {
  const list = parseStructuredList(raw);
  const items: ImportServiceSeed[] = [];
  const seen = new Set<string>();

  for (const entry of list) {
    if (typeof entry === 'string') {
      const [namePart, durPart, pricePart, descPart] = entry.split('|').map((s) => s.trim());
      if (!namePart) continue;
      const key = namePart.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const duration = parseOptionalNumber(durPart) ?? 10;
      const price = parseOptionalNumber(pricePart);
      if (duration <= 0) {
        return { items: [], error: `Invalid service duration for "${namePart}"` };
      }
      if (price !== null && price < 0) {
        return { items: [], error: `Negative service price for "${namePart}"` };
      }
      items.push({
        name: namePart,
        estimated_duration_min: Math.round(duration),
        price,
        description: descPart || null,
      });
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const name = readField(obj, ['name', 'service_name']);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const duration =
        parseOptionalNumber(
          obj.estimated_duration_min ?? obj.estimated_duration_minutes ?? obj.duration_min
        ) ?? 10;
      const price = parseOptionalNumber(obj.price ?? obj.fee_amount ?? obj.fee);
      if (duration <= 0) {
        return { items: [], error: `Invalid service duration for "${name}"` };
      }
      if (price !== null && price < 0) {
        return { items: [], error: `Negative service price for "${name}"` };
      }
      items.push({
        name,
        estimated_duration_min: Math.round(duration),
        price,
        description: readField(obj, ['description']) || null,
      });
    }
  }

  return { items, error: null };
}

function parseCountersField(raw: unknown): ImportCounterSeed[] {
  const list = parseStructuredList(raw);
  const items: ImportCounterSeed[] = [];
  const seen = new Set<string>();

  for (const entry of list) {
    if (typeof entry === 'string') {
      const [namePart, numberPart] = entry.split('|').map((s) => s.trim());
      if (!namePart) continue;
      const key = namePart.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ name: namePart, counter_number: numberPart || null });
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const name = readField(obj, ['name', 'counter_name']);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        name,
        counter_number: readField(obj, ['counter_number', 'number', 'code']) || null,
      });
    }
  }

  return items;
}

function parseProductsField(raw: unknown): { items: ImportProductSeed[]; error: string | null } {
  const list = parseStructuredList(raw);
  const items: ImportProductSeed[] = [];
  const seen = new Set<string>();

  for (const entry of list) {
    if (typeof entry === 'string') {
      const [namePart, pricePart, stockPart] = entry.split('|').map((s) => s.trim());
      if (!namePart) continue;
      const key = namePart.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const price = parseOptionalNumber(pricePart);
      if (price === null || price < 0) {
        return { items: [], error: `Invalid product price for "${namePart}"` };
      }
      const inStock = parseOptionalBoolean(stockPart) ?? true;
      items.push({ name: namePart, price: Math.round(price * 100) / 100, in_stock: inStock });
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const name = readField(obj, ['name', 'product_name']);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const price = parseOptionalNumber(obj.price);
      if (price === null || price < 0) {
        return { items: [], error: `Invalid product price for "${name}"` };
      }
      const inStock = parseOptionalBoolean(obj.in_stock) ?? true;
      items.push({ name, price: Math.round(price * 100) / 100, in_stock: inStock });
    }
  }

  return { items, error: null };
}

function inferSmartQCategoryFromOsmTags(tags: Record<string, unknown>): {
  category: string;
  subcategory: string | null;
} {
  const str = (key: string) =>
    typeof tags[key] === 'string' ? (tags[key] as string).trim().toLowerCase() : '';

  const healthcare = str('healthcare');
  const amenity = str('amenity');
  const shop = str('shop');
  const office = str('office');
  const craft = str('craft');

  if (
    healthcare ||
    ['hospital', 'clinic', 'doctors', 'dentist', 'pharmacy', 'veterinary'].includes(amenity)
  ) {
    return { category: 'healthcare', subcategory: healthcare || amenity || null };
  }
  if (
    ['hairdresser', 'beauty', 'cosmetics', 'massage', 'optician'].includes(shop) ||
    amenity === 'spa'
  ) {
    return { category: 'personal_care', subcategory: shop || amenity || null };
  }
  if (['bank', 'atm', 'bureau_de_change'].includes(amenity) || ['financial', 'insurance', 'accountant', 'tax_advisor'].includes(office)) {
    return { category: 'financial', subcategory: amenity || office || null };
  }
  if (['restaurant', 'cafe', 'fast_food', 'bakery', 'ice_cream', 'food_court'].includes(amenity) || ['bakery', 'confectionery', 'pastry'].includes(shop)) {
    return { category: 'food', subcategory: amenity || shop || null };
  }
  if (['school', 'college', 'university', 'kindergarten', 'language_school', 'driving_school', 'training'].includes(amenity)) {
    return { category: 'education', subcategory: amenity || null };
  }
  if (['car_repair', 'car_wash', 'fuel'].includes(amenity) || ['car_repair', 'car', 'motorcycle', 'tyres', 'car_parts'].includes(shop)) {
    return { category: 'automotive', subcategory: amenity || shop || null };
  }
  if (['post_office', 'police', 'townhall', 'courthouse', 'public_building'].includes(amenity) || ['government', 'administrative'].includes(office)) {
    return { category: 'utilities', subcategory: amenity || office || null };
  }
  if (['laundry', 'dry_cleaning', 'tailor', 'electronics_repair', 'hardware'].includes(shop) || Boolean(craft)) {
    return { category: 'home_services', subcategory: shop || craft || null };
  }
  if (shop) {
    return { category: 'shopping', subcategory: shop };
  }
  return { category: 'other', subcategory: amenity || office || null };
}

function extractGeoJsonCentroid(geometry: unknown): { lat: number | null; lng: number | null } {
  if (!geometry || typeof geometry !== 'object') return { lat: null, lng: null };
  const geo = geometry as { type?: unknown; coordinates?: unknown };
  if (geo.type === 'Point' && Array.isArray(geo.coordinates) && geo.coordinates.length >= 2) {
    const lng = parseOptionalNumber(geo.coordinates[0]);
    const lat = parseOptionalNumber(geo.coordinates[1]);
    return { lat, lng };
  }
  // Compute simple centroid for Polygon / MultiPolygon / LineString coordinates
  const pairs: Array<[number, number]> = [];
  const collect = (node: unknown) => {
    if (!Array.isArray(node)) return;
    if (
      node.length >= 2 &&
      typeof node[0] === 'number' &&
      typeof node[1] === 'number' &&
      Number.isFinite(node[0]) &&
      Number.isFinite(node[1])
    ) {
      pairs.push([node[0], node[1]]);
      return;
    }
    for (const child of node) {
      collect(child);
    }
  };
  collect(geo.coordinates);
  if (pairs.length === 0) return { lat: null, lng: null };
  const sumLng = pairs.reduce((acc, p) => acc + p[0], 0);
  const sumLat = pairs.reduce((acc, p) => acc + p[1], 0);
  return { lat: sumLat / pairs.length, lng: sumLng / pairs.length };
}

function normalizeOsmTagsRecord(
  tags: Record<string, unknown>,
  lat: number | null,
  lng: number | null
): Record<string, unknown> {
  const getTag = (keys: string[]) => readField(tags, keys);
  const name = getTag(['name', 'name:en', 'brand', 'operator']);
  const inferred = inferSmartQCategoryFromOsmTags(tags);
  const explicitCategory = getTag(['category']);
  const streetParts = [
    getTag(['addr:housenumber']),
    getTag(['addr:street']),
    getTag(['addr:suburb', 'addr:neighbourhood', 'addr:quarter']),
  ].filter(Boolean);
  const address = getTag(['addr:full', 'address']) || streetParts.join(', ');
  const locality = getTag([
    'locality',
    'addr:suburb',
    'addr:neighbourhood',
    'addr:quarter',
    'addr:district',
  ]);
  const city = getTag(['addr:city', 'city']) || 'Bhopal';

  const explicitSource = getTag(['data_source']);
  const safeOsmSource =
    explicitSource && isOpenStreetMapSourceLike({ data_source: explicitSource })
      ? explicitSource
      : 'openstreetmap_overpass';

  return {
    name,
    category: explicitCategory || inferred.category,
    subcategory: getTag(['subcategory']) || inferred.subcategory || '',
    address,
    locality,
    ward: getTag(['ward', 'addr:ward']),
    city,
    lat,
    lng,
    opening_hours: getTag(['opening_hours']),
    public_phone: getTag(['phone', 'contact:phone', 'public_phone', 'mobile']),
    data_source: safeOsmSource,
    verification_status: 'unverified',
    booking_enabled: false,
    is_demo: false,
  };
}

/**
 * Parses raw CSV, JSON, Overpass GeoJSON (FeatureCollection), or Overpass API JSON
 * into normalized key-value business records.
 */
export function extractRawRecordsFromFile(
  fileName: string,
  content: string
): { records: Record<string, unknown>[]; error: string | null } {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.json') || lower.endsWith('.geojson')) {
    try {
      const parsed: unknown = JSON.parse(content);
      const parsedObj =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;

      // Support Overpass / OpenStreetMap GeoJSON FeatureCollection
      if (parsedObj && parsedObj.type === 'FeatureCollection' && Array.isArray(parsedObj.features)) {
        const geoRecords: Record<string, unknown>[] = [];
        for (const feature of parsedObj.features) {
          if (!feature || typeof feature !== 'object') continue;
          const feat = feature as { properties?: unknown; geometry?: unknown };
          const props =
            feat.properties && typeof feat.properties === 'object' && !Array.isArray(feat.properties)
              ? (feat.properties as Record<string, unknown>)
              : {};
          const { lat, lng } = extractGeoJsonCentroid(feat.geometry);
          geoRecords.push(normalizeOsmTagsRecord(props, lat, lng));
        }
        return { records: geoRecords, error: null };
      }

      // Support raw Overpass API JSON ({ elements: [{ type, lat, lon, center, tags }] })
      if (parsedObj && Array.isArray(parsedObj.elements)) {
        const overpassRecords: Record<string, unknown>[] = [];
        for (const el of parsedObj.elements) {
          if (!el || typeof el !== 'object') continue;
          const item = el as {
            lat?: unknown;
            lon?: unknown;
            center?: { lat?: unknown; lon?: unknown };
            tags?: unknown;
          };
          const tags =
            item.tags && typeof item.tags === 'object' && !Array.isArray(item.tags)
              ? (item.tags as Record<string, unknown>)
              : {};
          if (Object.keys(tags).length === 0) continue;
          const lat = parseOptionalNumber(item.lat ?? item.center?.lat);
          const lng = parseOptionalNumber(item.lon ?? item.center?.lon);
          overpassRecords.push(normalizeOsmTagsRecord(tags, lat, lng));
        }
        return { records: overpassRecords, error: null };
      }

      const array = Array.isArray(parsed)
        ? parsed
        : parsedObj && Array.isArray(parsedObj.businesses)
          ? (parsedObj.businesses as unknown[])
          : parsedObj && Array.isArray(parsedObj.data)
            ? (parsedObj.data as unknown[])
            : null;

      if (!array) {
        return {
          records: [],
          error:
            'JSON/GeoJSON file must contain an array of business objects, { "businesses": [...] }, a GeoJSON FeatureCollection, or Overpass { "elements": [...] }.',
        };
      }

      const normalized = array
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === 'object' && !Array.isArray(item)
        )
        .map((obj) => {
          const lowered: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(obj)) {
            lowered[k.trim().toLowerCase()] = v;
          }
          return lowered;
        });

      return { records: normalized, error: null };
    } catch {
      return {
        records: [],
        error: 'Invalid JSON/GeoJSON file. Please check syntax and try again.',
      };
    }
  }

  const matrix = parseCsvRecords(content);
  if (matrix.length < 2) {
    return {
      records: [],
      error: 'CSV file must contain a header row and at least one data row.',
    };
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const records: Record<string, unknown>[] = [];

  for (let i = 1; i < matrix.length; i += 1) {
    const cells = matrix[i];
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c += 1) {
      if (headers[c]) {
        obj[headers[c]] = cells[c] ?? '';
      }
    }
    records.push(obj);
  }

  return { records, error: null };
}

/**
 * Parses raw CSV or JSON file content into locality/area records.
 */
export function extractRawLocalitiesFromFile(
  fileName: string,
  content: string
): { records: Record<string, unknown>[]; error: string | null } {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.json')) {
    try {
      const parsed: unknown = JSON.parse(content);
      const container = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      const array = Array.isArray(parsed)
        ? parsed
        : container && Array.isArray(container.localities)
          ? (container.localities as unknown[])
          : container && Array.isArray(container.areas)
            ? (container.areas as unknown[])
            : container && Array.isArray(container.data)
              ? (container.data as unknown[])
              : null;

      if (!array) {
        return {
          records: [],
          error: 'JSON file must contain an array of locality objects (or { "localities": [...] }).',
        };
      }

      const normalized = array
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === 'object' && !Array.isArray(item)
        )
        .map((obj) => {
          const lowered: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(obj)) {
            lowered[k.trim().toLowerCase()] = v;
          }
          return lowered;
        });

      return { records: normalized, error: null };
    } catch {
      return { records: [], error: 'Invalid JSON file. Please check JSON syntax and try again.' };
    }
  }

  return extractRawRecordsFromFile(fileName, content);
}

/**
 * Validates, deduplicates, and generates unique slugs for parsed business rows in chunks.
 * Supports nested services, counters, products, opening_hours, verification_status, and is_demo.
 */
export async function validateImportRecordsInChunks(params: {
  records: Record<string, unknown>[];
  existingSignatures: ExistingBusinessSignature[];
  defaultDataSource: string;
  chunkSize?: number;
  onProgress?: (processed: number, total: number) => void;
}): Promise<ParsedImportRow[]> {
  const {
    records,
    existingSignatures,
    defaultDataSource,
    chunkSize = 150,
    onProgress,
  } = params;

  const existingByDupKey = new Map<string, ExistingBusinessSignature>();
  const existingBySlug = new Map<string, ExistingBusinessSignature>();
  const usedSlugs = new Set<string>();

  for (const existing of existingSignatures) {
    existingByDupKey.set(buildDuplicateKey(existing.name, existing.locality), existing);
    if (existing.slug) {
      const slugLower = existing.slug.toLowerCase();
      existingBySlug.set(slugLower, existing);
      usedSlugs.add(slugLower);
    }
  }

  const seenInBatchKeys = new Set<string>();
  const results: ParsedImportRow[] = [];

  const allocateUniqueSlug = (
    explicitSlug: string,
    name: string,
    locality: string | null
  ): string => {
    const basePart =
      slugifyBusinessName(explicitSlug || (locality ? `${name}-${locality}` : name)) ||
      'smartq-business';
    let candidate = basePart;
    let suffix = 2;
    while (usedSlugs.has(candidate)) {
      candidate = `${basePart}-${suffix}`;
      suffix += 1;
    }
    usedSlugs.add(candidate);
    return candidate;
  };

  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    const rowNumber = i + 2;

    const rawName = readField(record, ['name', 'business_name', 'shop_name']);
    const rawCategory = readField(record, ['category', 'service_category']);
    const explicitSlug = readField(record, ['slug']);
    const subcategory = readField(record, ['subcategory', 'sub_category']) || null;
    const address = readField(record, ['address', 'street_address']) || null;
    const locality = readField(record, ['locality', 'area', 'neighborhood']) || null;
    const ward = readField(record, ['ward', 'ward_no', 'ward_number']) || null;
    const city = readField(record, ['city']) || 'Bhopal';
    const openingHours = readField(record, ['opening_hours', 'hours', 'timings']) || null;
    const publicPhone = readField(record, ['public_phone', 'phone', 'contact_phone']) || null;
    const rawVerificationStatus = readField(record, ['verification_status']) || null;
    const dataSource =
      readField(record, ['data_source', 'source']) ||
      defaultDataSource.trim() ||
      'bhopal_dataset_import';
    const isOsm = isOpenStreetMapSource({
      data_source: dataSource,
      verification_status: rawVerificationStatus,
      source: record.source,
      provider: record.provider,
      dataset: record.dataset,
      origin: record.origin,
      osm_id: record.osm_id,
      osm_type: record.osm_type,
    });
    const verificationStatus = isOsm
      ? !rawVerificationStatus ||
        /^(verified|approved|bookable|active)$/i.test(rawVerificationStatus.trim())
        ? 'unverified'
        : rawVerificationStatus
      : rawVerificationStatus;
    const rawBookingEnabled = parseOptionalBoolean(
      record.booking_enabled ?? record.supports_smartq_booking
    );
    const bookingEnabled = isOsm ? false : rawBookingEnabled;
    const isDemo =
      parseOptionalBoolean(record.is_demo) ??
      (dataSource.toLowerCase() === DEMO_DATA_SOURCE_MARKER ||
        rawName.toLowerCase().startsWith('[demo]'));

    const rawLat = parseOptionalNumber(record.lat ?? record.latitude);
    const rawLng = parseOptionalNumber(record.lng ?? record.longitude);
    const coordsValid = hasValidCoordinates(rawLat, rawLng);
    const hasPartialCoords = (rawLat !== null || rawLng !== null) && !coordsValid;

    const parsedServices = parseServicesField(record.services);
    const parsedCounters = parseCountersField(record.counters);
    const parsedProducts = parseProductsField(record.products);

    let validationStatus: ImportRowStatus = 'ready';
    let reason: string | null = null;
    let existingBusinessId: string | null = null;

    if (!rawName) {
      validationStatus = 'invalid';
      reason = 'Missing required field: name';
    } else if (!rawCategory) {
      validationStatus = 'invalid';
      reason = 'Missing required field: category';
    } else if (parsedServices.error) {
      validationStatus = 'invalid';
      reason = parsedServices.error;
    } else if (parsedProducts.error) {
      validationStatus = 'invalid';
      reason = parsedProducts.error;
    } else {
      const dupKey = buildDuplicateKey(rawName, locality);
      const slugCandidate = slugifyBusinessName(
        explicitSlug || (locality ? `${rawName}-${locality}` : rawName)
      );
      const matchedExisting =
        existingByDupKey.get(dupKey) ??
        (explicitSlug ? existingBySlug.get(slugCandidate) : undefined);

      if (matchedExisting) {
        validationStatus = 'duplicate';
        existingBusinessId = matchedExisting.id ?? null;
        reason = 'Matches existing business in Supabase (idempotent skip)';
      } else if (seenInBatchKeys.has(dupKey)) {
        validationStatus = 'duplicate';
        reason = 'Duplicate row within uploaded file (same name & locality)';
      } else {
        seenInBatchKeys.add(dupKey);
      }
    }

    if (validationStatus === 'ready' && hasPartialCoords) {
      reason = 'Invalid lat/lng omitted (imported without coordinates)';
    }

    const normalizedCategory = rawCategory ? normalizeBusinessCategory(rawCategory) : 'other';
    const slug =
      validationStatus === 'ready'
        ? allocateUniqueSlug(explicitSlug, rawName, locality)
        : slugifyBusinessName(explicitSlug || rawName);

    results.push({
      rowNumber,
      rawName,
      rawCategory,
      name: rawName,
      slug,
      category: normalizedCategory,
      subcategory,
      address,
      locality,
      ward,
      city,
      lat: coordsValid ? rawLat : null,
      lng: coordsValid ? rawLng : null,
      opening_hours: openingHours,
      public_phone: publicPhone,
      verification_status: verificationStatus,
      data_source: dataSource,
      booking_enabled: bookingEnabled,
      is_demo: isDemo,
      is_osm: isOsm,
      services: parsedServices.items,
      counters: parsedCounters,
      products: parsedProducts.items,
      existingBusinessId,
      validationStatus,
      reason,
    });

    if ((i + 1) % chunkSize === 0 || i === records.length - 1) {
      onProgress?.(i + 1, records.length);
      await yieldToMainThread();
    }
  }

  return results;
}

/**
 * Validates and deduplicates Bhopal localities/areas for idempotent import into public.localities.
 */
export async function validateLocalityRecordsInChunks(params: {
  records: Record<string, unknown>[];
  existingLocalities: ExistingLocalitySignature[];
  defaultDataSource: string;
  chunkSize?: number;
  onProgress?: (processed: number, total: number) => void;
}): Promise<ParsedLocalityImportRow[]> {
  const {
    records,
    existingLocalities,
    defaultDataSource,
    chunkSize = 150,
    onProgress,
  } = params;

  const existingSlugs = new Set<string>();
  const existingKeys = new Set<string>();
  for (const loc of existingLocalities) {
    existingSlugs.add(loc.slug.trim().toLowerCase());
    existingKeys.add(buildLocalityDuplicateKey(loc.name, loc.city));
  }

  const seenInBatchSlugs = new Set<string>();
  const seenInBatchKeys = new Set<string>();
  const results: ParsedLocalityImportRow[] = [];

  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    const rowNumber = i + 2;

    const rawName = readField(record, ['name', 'locality', 'area', 'area_name']);
    const rawSlug = readField(record, ['slug']);
    const ward = readField(record, ['ward', 'ward_no', 'ward_number']) || null;
    const city = readField(record, ['city']) || 'Bhopal';
    const dataSource =
      readField(record, ['data_source', 'source']) ||
      defaultDataSource.trim() ||
      'bhopal_locality_import';

    const rawLat = parseOptionalNumber(record.lat ?? record.latitude);
    const rawLng = parseOptionalNumber(record.lng ?? record.longitude);
    const coordsValid = hasValidCoordinates(rawLat, rawLng);
    const hasPartialCoords = (rawLat !== null || rawLng !== null) && !coordsValid;

    const slug = slugifyBusinessName(rawSlug || rawName);
    const dupKey = buildLocalityDuplicateKey(rawName, city);

    let validationStatus: ImportRowStatus = 'ready';
    let reason: string | null = null;

    if (!rawName) {
      validationStatus = 'invalid';
      reason = 'Missing required field: name';
    } else if (!slug) {
      validationStatus = 'invalid';
      reason = 'Unable to derive a valid slug from locality name';
    } else if (existingSlugs.has(slug) || existingKeys.has(dupKey)) {
      validationStatus = 'duplicate';
      reason = 'Locality already exists in public.localities (idempotent skip)';
    } else if (seenInBatchSlugs.has(slug) || seenInBatchKeys.has(dupKey)) {
      validationStatus = 'duplicate';
      reason = 'Duplicate locality row within uploaded file';
    } else {
      seenInBatchSlugs.add(slug);
      seenInBatchKeys.add(dupKey);
    }

    if (validationStatus === 'ready' && hasPartialCoords) {
      reason = 'Invalid lat/lng omitted (imported without center coordinates)';
    }

    results.push({
      rowNumber,
      rawName,
      name: rawName,
      slug,
      ward,
      city,
      lat: coordsValid ? rawLat : null,
      lng: coordsValid ? rawLng : null,
      data_source: dataSource,
      validationStatus,
      reason,
    });

    if ((i + 1) % chunkSize === 0 || i === records.length - 1) {
      onProgress?.(i + 1, records.length);
      await yieldToMainThread();
    }
  }

  return results;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildFailedRowsCsv(rows: FailedImportRowReport[]): string {
  const header = ['row_number', 'name', 'category', 'locality', 'error_reason'].join(',');
  const lines = rows.map((row) =>
    [
      escapeCsvCell(row.rowNumber),
      escapeCsvCell(row.name),
      escapeCsvCell(row.category),
      escapeCsvCell(row.locality),
      escapeCsvCell(row.errorReason),
    ].join(',')
  );
  return [header, ...lines].join('\n');
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/csv;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
