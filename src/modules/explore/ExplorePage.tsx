import { Clock, Heart, List, Map as MapIcon, Phone, Search, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BhopalServiceMap,
  BusinessListCard,
  LocationSelector,
  StatusSurface,
} from '../../components';
import { OrbitalGridEmblem } from '../../components/CinematicVisuals';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useLocationContext } from '../../contexts/LocationContext';
import { BHOPAL_46_ENRICHED_BUSINESSES } from '../../data/bhopalEnrichedDirectory';
import {
  HEALTHCARE_SUBFILTERS,
  SERVICE_CATEGORIES,
  getCategoryById,
  type HealthcareSubfilter,
  type ServiceCategoryId,
} from '../../lib/categories';
import { useSavedItems } from '../../lib/favorites';
import { getLocalizedCategoryText } from '../../lib/i18n';
import { RADIUS_OPTIONS, type RadiusOptionValue } from '../../lib/location';
import type { RankedBusinessItem } from '../../lib/ranking';
import { isSupabaseConfigured } from '../../lib/supabase';
import { businessService, type DemoListingFilter } from '../../services';

const BHOPAL_DIRECTORY_LOCALITIES = Array.from(
  new Set(BHOPAL_46_ENRICHED_BUSINESSES.map((b) => b.locality).filter(Boolean))
).sort((a, b) => a.localeCompare(b));

const LIST_PAGE_SIZE = 12;
const MAP_PAGE_SIZE = 200;

type ViewMode = 'list' | 'map';

export function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, profile, user } = useAuth();
  const { location, selectCustomLocation } = useLocationContext();
  const { favoriteIds } = useSavedItems(user?.id);
  const { language, t } = useLanguage();

  const initialCategoryParam = searchParams.get('category');
  const initialCategory = getCategoryById(initialCategoryParam)?.id ?? null;
  const initialSub: HealthcareSubfilter =
    searchParams.get('sub') === 'hospitals' ? 'hospitals' : 'all';
  const initialQuery = searchParams.get('q') ?? '';
  const initialView: ViewMode = searchParams.get('view') === 'map' ? 'map' : 'list';

  const [searchInput, setSearchInput] = useState(initialQuery);
  const [appliedQuery, setAppliedQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategoryId | null>(
    initialCategory
  );
  const [healthcareSubfilter, setHealthcareSubfilter] = useState<HealthcareSubfilter>(initialSub);
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('');
  const [selectedLocalityFilter, setSelectedLocalityFilter] = useState<string>('');
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [verifiedInfoOnly, setVerifiedInfoOnly] = useState(false);
  const [hasPublicContactOnly, setHasPublicContactOnly] = useState(false);
  const [radiusKm, setRadiusKm] = useState<RadiusOptionValue>(null);
  const [demoFilter, setDemoFilter] = useState<DemoListingFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>(initialView);
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<RankedBusinessItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const syncUrlParams = useCallback(
    (next: {
      q?: string;
      category?: ServiceCategoryId | null;
      sub?: HealthcareSubfilter;
      view?: ViewMode;
    }) => {
      const updated = new URLSearchParams();
      const qVal = (next.q ?? appliedQuery).trim();
      const catVal = next.category !== undefined ? next.category : selectedCategory;
      const subVal = next.sub ?? healthcareSubfilter;
      const viewVal = next.view ?? viewMode;

      if (qVal) updated.set('q', qVal);
      if (catVal) updated.set('category', catVal);
      if (catVal === 'healthcare' && subVal === 'hospitals') updated.set('sub', 'hospitals');
      if (viewVal === 'map') updated.set('view', 'map');

      setSearchParams(updated, { replace: true });
    },
    [appliedQuery, selectedCategory, healthcareSubfilter, viewMode, setSearchParams]
  );

  const effectivePageSize = viewMode === 'map' || favoritesOnly ? MAP_PAGE_SIZE : LIST_PAGE_SIZE;
  const effectivePage = viewMode === 'map' || favoritesOnly ? 1 : page;

  const fetchBusinesses = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    const result = await businessService.searchBusinesses({
      query: appliedQuery,
      category: selectedCategory,
      subcategory: selectedSubcategory || null,
      healthcareSubfilter: selectedCategory === 'healthcare' ? healthcareSubfilter : 'all',
      userCoords: location.coords,
      localityName: location.source === 'locality' ? location.label : null,
      localityFilter: selectedLocalityFilter || null,
      openNowOnly,
      verifiedInfoOnly,
      hasPublicContactOnly,
      radiusKm,
      demoFilter,
      page: effectivePage,
      pageSize: effectivePageSize,
    });

    if (!result.connected) {
      setItems([]);
      setTotalCount(0);
      setHasMore(false);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }

    if (result.error) {
      setItems([]);
      setTotalCount(0);
      setHasMore(false);
      setErrorMessage(result.error);
      setIsLoading(false);
      return;
    }

    setItems(result.data?.items ?? []);
    setTotalCount(result.data?.totalCount ?? 0);
    setHasMore(result.data?.hasMore ?? false);
    setIsLoading(false);
  }, [
    appliedQuery,
    selectedCategory,
    selectedSubcategory,
    healthcareSubfilter,
    location.coords,
    location.label,
    location.source,
    selectedLocalityFilter,
    openNowOnly,
    verifiedInfoOnly,
    hasPublicContactOnly,
    radiusKm,
    demoFilter,
    effectivePage,
    effectivePageSize,
  ]);

  useEffect(() => {
    void fetchBusinesses();
  }, [fetchBusinesses]);

  const availableSubcategories = useMemo(() => {
    const set = new Set<string>();
    for (const rec of BHOPAL_46_ENRICHED_BUSINESSES) {
      if (!selectedCategory || rec.category === selectedCategory) {
        if (rec.subcategory) set.add(rec.subcategory);
      }
    }
    for (const item of items) {
      if (item.subcategory && (!selectedCategory || item.category === selectedCategory)) {
        set.add(item.subcategory);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [selectedCategory, items]);

  const displayedItems = useMemo(() => {
    if (!favoritesOnly) return items;
    const favSet = new Set(favoriteIds);
    return items.filter((item) => favSet.has(item.id));
  }, [items, favoritesOnly, favoriteIds]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchInput.trim();
    setAppliedQuery(trimmed);
    setPage(1);
    syncUrlParams({ q: trimmed });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedQuery('');
    setPage(1);
    syncUrlParams({ q: '' });
  };

  const handleSelectCategory = (catId: ServiceCategoryId | null) => {
    setSelectedCategory(catId);
    setSelectedSubcategory('');
    if (catId !== 'healthcare') {
      setHealthcareSubfilter('all');
    }
    setPage(1);
    syncUrlParams({
      category: catId,
      sub: catId === 'healthcare' ? healthcareSubfilter : 'all',
    });
  };

  const handleSelectHealthcareSub = (sub: HealthcareSubfilter) => {
    setHealthcareSubfilter(sub);
    setPage(1);
    syncUrlParams({ category: 'healthcare', sub });
  };

  const handleSelectRadius = (nextRadius: RadiusOptionValue) => {
    setRadiusKm(nextRadius);
    setPage(1);
  };

  const handleToggleView = (nextView: ViewMode) => {
    setViewMode(nextView);
    if (nextView === 'list') {
      setPage(1);
    }
    syncUrlParams({ view: nextView });
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / LIST_PAGE_SIZE));
  const firstName = profile?.full_name?.trim().split(/\s+/)[0] || null;
  const greetingLine = isAuthenticated && firstName
    ? language === 'hi'
      ? `नमस्ते, ${firstName}`
      : `Welcome back, ${firstName}`
    : language === 'hi'
      ? 'भोपाल सेवा खोज'
      : 'Find calm, local care near you';

  const pastelTileClasses = [
    'sq-pastel-peach',
    'sq-pastel-lavender',
    'sq-pastel-teal',
    'sq-pastel-blush',
    'sq-pastel-ivory',
  ];

  return (
    <div className="space-y-6">
      {/* Welcoming Bhopal Greeting, Orbital Grid Emblem & View Toggle */}
      <section className="sq-obsidian-panel relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="sq-cinema-grid absolute inset-0 opacity-75" aria-hidden="true" />
        <div className="sq-lavender-aura -top-20 -right-12 h-52 w-80 opacity-30" aria-hidden="true" />
        <div className="sq-emerald-aura -bottom-20 -left-10 h-44 w-56 opacity-25" aria-hidden="true" />
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between min-w-0">
          <div className="flex items-center gap-4 min-w-0">
            <OrbitalGridEmblem
              count={!isLoading && totalCount > 0 ? totalCount : undefined}
              label="Bhopal"
            />
            <div className="max-w-xl space-y-1 min-w-0">
              <p className="text-xs font-semibold text-[var(--sq-accent)]">{greetingLine}</p>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--sq-text-strong)]">
                {t('explore.title')}
              </h1>
              <p className="text-xs sm:text-[15px] leading-relaxed text-[var(--sq-text-muted)]">
                {t('explore.description')}
              </p>
            </div>
          </div>

          <div
            className="sq-theme-segment inline-flex items-center gap-1 rounded-2xl border border-[var(--sq-border-subtle)] p-1 shrink-0 self-start lg:self-end"
            role="group"
            aria-label="Results view mode"
          >
            <button
              type="button"
              onClick={() => handleToggleView('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'list'
                  ? 'sq-btn-primary'
                  : 'text-[var(--sq-text-muted)] hover:bg-[var(--sq-surface)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              <List className="h-4 w-4" aria-hidden="true" />
              <span>{t('explore.listView')}</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleView('map')}
              aria-pressed={viewMode === 'map'}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'map'
                  ? 'sq-btn-primary'
                  : 'text-[var(--sq-text-muted)] hover:bg-[var(--sq-surface)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              <MapIcon className="h-4 w-4" aria-hidden="true" />
              <span>{t('explore.mapView')}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Location Selector */}
      <LocationSelector />

      {/* Search, Radius & Pastel Service Category Tiles */}
      <section className="sq-glass-card p-5 sm:p-6 space-y-5">
        <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sq-accent)]"
              aria-hidden="true"
            />
            <label htmlFor="explore-search-input" className="sr-only">
              {t('explore.searchPlaceholder')}
            </label>
            <input
              id="explore-search-input"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('explore.searchPlaceholder')}
              className="sq-input w-full min-h-[48px] rounded-2xl pl-11 pr-10 py-2 text-sm"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--sq-text-subtle)] hover:text-[var(--sq-text-strong)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            className="sq-btn-primary min-h-[48px] rounded-2xl px-6 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('explore.searchButton')}
          </button>
        </form>

        {/* Progressive Radius & Listing Source Filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--sq-text-muted)] mr-1">
              {t('explore.radiusLabel')}
            </span>
            <div className="sq-theme-segment inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--sq-border-subtle)] p-1">
              {RADIUS_OPTIONS.map((option) => {
                const active = radiusKm === option.value;
                return (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => handleSelectRadius(option.value)}
                    aria-pressed={active}
                    className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'sq-btn-primary'
                        : 'text-[var(--sq-text-muted)] hover:bg-[var(--sq-surface)] hover:text-[var(--sq-text-strong)]'
                    }`}
                  >
                    {option.value === null ? t('explore.radiusAll') : option.label}
                  </button>
                );
              })}
            </div>
            {typeof radiusKm === 'number' && !location.coords ? (
              <span className="text-xs font-medium text-[var(--sq-warn-text)]">
                {t('explore.radiusNeedsLocation')}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--sq-text-muted)] mr-1">Listings:</span>
            <div className="sq-theme-segment inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--sq-border-subtle)] p-1">
              {(
                [
                  { id: 'all', label: 'All Listings' },
                  { id: 'real_only', label: 'Bhopal Listings Only' },
                  { id: 'demo_only', label: 'Demo Sandbox Only' },
                ] as const
              ).map((opt) => {
                const active = demoFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setDemoFilter(opt.id);
                      setPage(1);
                    }}
                    aria-pressed={active}
                    className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'sq-btn-primary'
                        : 'text-[var(--sq-text-muted)] hover:bg-[var(--sq-surface)] hover:text-[var(--sq-text-strong)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setFavoritesOnly((prev) => !prev);
                setPage(1);
              }}
              aria-pressed={favoritesOnly}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                favoritesOnly
                  ? 'border-rose-400/60 bg-rose-500/20 text-rose-300'
                  : 'border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-current' : ''}`} aria-hidden="true" />
              <span>Favourites{favoriteIds.length > 0 ? ` (${favoriteIds.length})` : ''}</span>
            </button>
          </div>
        </div>

        {/* Enriched Directory Filters: Locality, Subcategory, Open Now (IST), Verified Info, Public Contact */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[var(--sq-border-subtle)]">
          <div className="flex items-center gap-1.5">
            <label htmlFor="explore-locality-filter" className="text-xs font-semibold text-[var(--sq-text-muted)] whitespace-nowrap">
              Locality:
            </label>
            <select
              id="explore-locality-filter"
              value={selectedLocalityFilter}
              onChange={(e) => {
                setSelectedLocalityFilter(e.target.value);
                setPage(1);
              }}
              className="sq-input min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-medium"
            >
              <option value="">All Bhopal Localities</option>
              {BHOPAL_DIRECTORY_LOCALITIES.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          {availableSubcategories.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <label htmlFor="explore-subcategory-filter" className="text-xs font-semibold text-[var(--sq-text-muted)] whitespace-nowrap">
                Subcategory:
              </label>
              <select
                id="explore-subcategory-filter"
                value={selectedSubcategory}
                onChange={(e) => {
                  setSelectedSubcategory(e.target.value);
                  setPage(1);
                }}
                className="sq-input min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-medium max-w-[220px]"
              >
                <option value="">All Subcategories</option>
                {availableSubcategories.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setOpenNowOnly((prev) => !prev);
              setPage(1);
            }}
            aria-pressed={openNowOnly}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              openNowOnly
                ? 'sq-btn-primary border-transparent'
                : 'border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Now (Verified Hours)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setVerifiedInfoOnly((prev) => !prev);
              setPage(1);
            }}
            aria-pressed={verifiedInfoOnly}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              verifiedInfoOnly
                ? 'sq-btn-primary border-transparent'
                : 'border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Verified Info</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHasPublicContactOnly((prev) => !prev);
              setPage(1);
            }}
            aria-pressed={hasPublicContactOnly}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              hasPublicContactOnly
                ? 'sq-btn-primary border-transparent'
                : 'border-[var(--sq-border-subtle)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)] hover:text-[var(--sq-text-strong)]'
            }`}
          >
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Has Public Contact</span>
          </button>
        </div>

        {/* 10 Core Service Categories as Soft Pastel Tiles */}
        <div className="space-y-3 pt-4 border-t border-[var(--sq-border-subtle)]">
          <p className="text-xs font-semibold text-[var(--sq-text-muted)]">
            {t('explore.categoriesLabel')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSelectCategory(null)}
              aria-pressed={selectedCategory === null}
              className={`min-h-[44px] rounded-2xl border px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === null
                  ? 'sq-btn-primary border-transparent'
                  : 'sq-pastel-ivory text-[var(--sq-text-strong)] hover:-translate-y-0.5'
              }`}
            >
              {t('explore.allCategories')}
            </button>
            {SERVICE_CATEGORIES.map((cat, idx) => {
              const active = selectedCategory === cat.id;
              const localized = getLocalizedCategoryText(language, cat.id, cat);
              const tileTint = pastelTileClasses[idx % pastelTileClasses.length];
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-2xl border px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'sq-btn-primary border-transparent'
                      : `${tileTint} text-[var(--sq-text-strong)] hover:-translate-y-0.5`
                  }`}
                >
                  {localized.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Healthcare Subfilter for Hospitals */}
          {selectedCategory === 'healthcare' ? (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <span className="text-xs font-semibold text-[var(--sq-text-muted)]">
                {t('explore.healthcareFocus')}
              </span>
              <div className="sq-theme-segment inline-flex items-center gap-1 rounded-2xl border border-[var(--sq-border-subtle)] p-1">
                {HEALTHCARE_SUBFILTERS.map((sub) => {
                  const active = healthcareSubfilter === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => handleSelectHealthcareSub(sub.id)}
                      aria-pressed={active}
                      className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'sq-btn-primary'
                          : 'text-[var(--sq-text-muted)] hover:bg-[var(--sq-surface)] hover:text-[var(--sq-text-strong)]'
                      }`}
                    >
                      {sub.id === 'hospitals'
                        ? t('explore.hospitalsOnly')
                        : t('explore.allHealthcare')}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Transparent SmartQ Hospital Recommendation Ranking Info */}
      {selectedCategory === 'healthcare' ? (
        <StatusSurface
          tone="neutral"
          title="SmartQ Hospital Recommendation Ranking Active"
          description="Healthcare listings are ordered using a deterministic score combining Bayesian review-confidence adjustment (prior weight m = 25), Haversine distance, active service availability, and SmartQ booking support. Top listings are labeled SmartQ Recommended for discovery convenience and do not represent official medical quality ratings."
        />
      ) : null}

      {/* Unconfigured Supabase notice */}
      {!isSupabaseConfigured ? (
        <StatusSurface
          tone="warning"
          title="Supabase not connected yet"
          description="Live business listings load directly from public.businesses in Supabase. No sample businesses are fabricated locally. Connect VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to view live Bhopal service data."
          action={
            <Link
              to="/health"
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              System Health
            </Link>
          }
        />
      ) : null}

      {/* Query Error State */}
      {errorMessage ? (
        <StatusSurface
          tone="error"
          title="Unable to load business listings"
          description={errorMessage}
          action={
            <button
              type="button"
              onClick={() => void fetchBusinesses()}
              className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
          }
        />
      ) : null}

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sq-text-muted)]">
        <span className="font-mono font-medium tabular-nums">
          {isLoading
            ? t('explore.loading')
            : favoritesOnly
              ? `${displayedItems.length} favourite${displayedItems.length === 1 ? '' : 's'} shown`
              : viewMode === 'map'
                ? `${displayedItems.length} shown on map${totalCount > 0 ? ` · ${totalCount} total matched` : ''}`
                : `${displayedItems.length} shown on page ${page}${totalCount > 0 ? ` · ${totalCount} total matched` : ''}`}
        </span>
        {selectedCategory ? (
          <span className="font-semibold text-[var(--sq-accent)]">
            {getLocalizedCategoryText(
              language,
              selectedCategory,
              getCategoryById(selectedCategory)!
            ).label}
          </span>
        ) : null}
      </div>

      {/* Main Content: Map View or List View */}
      {viewMode === 'map' ? (
        <div className="sq-glass-card overflow-hidden p-1.5">
          <BhopalServiceMap
            businesses={displayedItems}
            center={location.coords}
            radiusKm={radiusKm}
            isLoading={isLoading}
            onUserLocated={(coords) =>
              selectCustomLocation({
                label: 'Current GPS Location',
                coords,
                localityId: null,
              })
            }
          />
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" role="status" aria-live="polite">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="sq-glass-card h-32 animate-pulse" />
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <section className="sq-glass-card p-6 sm:p-8 text-center space-y-3">
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            {favoritesOnly ? 'No saved favourites matched' : t('explore.noResultsTitle')}
          </h2>
          <p className="text-sm text-[var(--sq-text-muted)] max-w-md mx-auto leading-relaxed">
            {favoritesOnly
              ? favoriteIds.length === 0
                ? 'Tap the heart icon on any Bhopal business card or profile to save it to your favourites.'
                : 'None of your saved favourites matched the active category, search, or radius filter.'
              : !isSupabaseConfigured
                ? 'Connect Supabase and publish active records in public.businesses to populate Bhopal service discovery.'
                : 'No active businesses matched your current search, category, or radius filter. Try expanding the radius to All or clearing filters.'}
          </p>
          {appliedQuery ||
          selectedCategory ||
          selectedSubcategory ||
          selectedLocalityFilter ||
          openNowOnly ||
          verifiedInfoOnly ||
          hasPublicContactOnly ||
          radiusKm !== null ||
          demoFilter !== 'all' ||
          favoritesOnly ? (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setAppliedQuery('');
                  setSelectedCategory(null);
                  setSelectedSubcategory('');
                  setSelectedLocalityFilter('');
                  setOpenNowOnly(false);
                  setVerifiedInfoOnly(false);
                  setHasPublicContactOnly(false);
                  setHealthcareSubfilter('all');
                  setRadiusKm(null);
                  setDemoFilter('all');
                  setFavoritesOnly(false);
                  setPage(1);
                  setSearchParams({}, { replace: true });
                }}
                className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2 text-sm font-semibold cursor-pointer"
              >
                {t('explore.resetFilters')}
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {displayedItems.map((business) => (
            <BusinessListCard key={business.id} business={business} />
          ))}
        </div>
      )}

      {/* Pagination Controls (List Mode Only) */}
      {viewMode === 'list' && !favoritesOnly && isSupabaseConfigured && !errorMessage && (page > 1 || hasMore) ? (
        <nav
          aria-label="Business results pagination"
          className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--sq-border-subtle)]"
        >
          <button
            type="button"
            disabled={page <= 1 || isLoading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {t('explore.previous')}
          </button>

          <span className="text-xs font-mono font-semibold tabular-nums text-[var(--sq-text)]">
            Page {page} of {totalPages}
          </span>

          <button
            type="button"
            disabled={!hasMore || isLoading}
            onClick={() => setPage((p) => p + 1)}
            className="sq-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {t('explore.next')}
          </button>
        </nav>
      ) : null}
    </div>
  );
}
