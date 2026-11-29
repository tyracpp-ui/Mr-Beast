export type ServiceCategoryId =
  | 'healthcare'
  | 'personal_care'
  | 'shopping'
  | 'food'
  | 'utilities'
  | 'automotive'
  | 'financial'
  | 'education'
  | 'home_services'
  | 'other';

export interface ServiceCategoryDefinition {
  id: ServiceCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  aliases: string[];
}

export const SERVICE_CATEGORIES: readonly ServiceCategoryDefinition[] = [
  {
    id: 'healthcare',
    label: 'Healthcare',
    shortLabel: 'Healthcare',
    description: 'Hospitals, clinics, diagnostics, and pharmacies',
    aliases: ['healthcare', 'health', 'hospital', 'hospitals', 'clinic', 'medical', 'pharmacy'],
  },
  {
    id: 'personal_care',
    label: 'Personal Care / Salon / Barber',
    shortLabel: 'Personal Care',
    description: 'Salons, barbershops, spas, and grooming studios',
    aliases: ['personal_care', 'personal care', 'salon', 'barber', 'spa', 'grooming', 'beauty'],
  },
  {
    id: 'shopping',
    label: 'Shopping / Grocery',
    shortLabel: 'Shopping',
    description: 'Supermarkets, grocery stores, and local retail counters',
    aliases: ['shopping', 'grocery', 'supermarket', 'retail', 'mart', 'store'],
  },
  {
    id: 'food',
    label: 'Food / Restaurants / Cafes',
    shortLabel: 'Food & Cafes',
    description: 'Restaurants, cafes, bakeries, and takeaway counters',
    aliases: ['food', 'restaurant', 'restaurants', 'cafe', 'cafes', 'dining', 'bakery'],
  },
  {
    id: 'utilities',
    label: 'Utilities / Public Services',
    shortLabel: 'Utilities',
    description: 'Municipal offices, bill centers, and public service desks',
    aliases: ['utilities', 'public services', 'public_services', 'government', 'civic', 'utility'],
  },
  {
    id: 'automotive',
    label: 'Automotive / Repair',
    shortLabel: 'Automotive',
    description: 'Car and bike service centers, workshops, and tyre care',
    aliases: ['automotive', 'auto', 'repair', 'garage', 'workshop', 'mechanic', 'vehicle'],
  },
  {
    id: 'financial',
    label: 'Financial Services',
    shortLabel: 'Financial',
    description: 'Banks, insurance branches, tax, and advisory desks',
    aliases: ['financial', 'finance', 'bank', 'banking', 'insurance', 'accounting', 'tax'],
  },
  {
    id: 'education',
    label: 'Education / Learning',
    shortLabel: 'Education',
    description: 'Coaching centers, admissions offices, and training institutes',
    aliases: ['education', 'learning', 'coaching', 'institute', 'school', 'college', 'tuition'],
  },
  {
    id: 'home_services',
    label: 'Home & Local Services',
    shortLabel: 'Home Services',
    description: 'Appliance repair, laundry, tailoring, and maintenance shops',
    aliases: ['home_services', 'home services', 'home & local services', 'laundry', 'maintenance'],
  },
  {
    id: 'other',
    label: 'Other Local Services',
    shortLabel: 'Other',
    description: 'General local businesses and community service providers',
    aliases: ['other', 'other local services', 'general', 'local'],
  },
] as const;

export const HEALTHCARE_SUBFILTERS = [
  { id: 'all', label: 'All Healthcare' },
  { id: 'hospitals', label: 'Hospitals' },
] as const;

export type HealthcareSubfilter = (typeof HEALTHCARE_SUBFILTERS)[number]['id'];

export function getCategoryById(id: string | null | undefined): ServiceCategoryDefinition | undefined {
  if (!id) return undefined;
  return SERVICE_CATEGORIES.find((cat) => cat.id === id);
}

export function normalizeBusinessCategory(rawCategory: string | null | undefined): ServiceCategoryId {
  if (!rawCategory) return 'other';
  const cleaned = rawCategory.trim().toLowerCase();
  const matched = SERVICE_CATEGORIES.find(
    (cat) => cat.id === cleaned || cat.label.toLowerCase() === cleaned || cat.aliases.some((alias) => cleaned.includes(alias))
  );
  return matched ? matched.id : 'other';
}

export function formatCategoryLabel(rawCategory: string | null | undefined): string {
  const id = normalizeBusinessCategory(rawCategory);
  return getCategoryById(id)?.label ?? rawCategory ?? 'Other Local Services';
}

export function isHospitalListing(
  category: string | null | undefined,
  subcategory: string | null | undefined,
  name: string | null | undefined
): boolean {
  const combined = `${category ?? ''} ${subcategory ?? ''} ${name ?? ''}`.toLowerCase();
  return combined.includes('hospital') || combined.includes('multi-specialty') || combined.includes('multispecialty');
}
