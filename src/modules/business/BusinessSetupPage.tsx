import { Bell, CheckCircle2, HeartHandshake, Monitor, Plus, Save, Sparkles, Trash2, UserPlus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { StatusSurface } from '../../components';
import { useAuth } from '../../contexts/AuthContext';
import {
  buildOnboardingChecklist,
  evaluateBusinessVerificationReadiness,
  getCategoryServiceTemplates,
  isOsmListing,
} from '../../lib/businessIntelligence';
import { SERVICE_CATEGORIES } from '../../lib/categories';
import { BHOPAL_LOCALITIES } from '../../lib/location';
import {
  DEFAULT_PRIORITY_RATIO,
  clampPriorityRatio,
  describeFairSchedulingPolicy,
} from '../../lib/priority';
import { slugifyBusinessName } from '../../lib/queue';
import {
  ownerService,
  type BusinessCounterItem,
  type BusinessDiscoveryItem,
  type BusinessServiceItem,
} from '../../services';

interface BusinessSetupPageProps {
  business: BusinessDiscoveryItem | null;
  onBusinessSaved: (saved: BusinessDiscoveryItem) => void;
}

export function BusinessSetupPage({ business, onBusinessSaved }: BusinessSetupPageProps) {
  const { user } = useAuth();

  const [name, setName] = useState(business?.name ?? '');
  const [slug, setSlug] = useState(business?.slug ?? '');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(business?.slug));
  const [category, setCategory] = useState(business?.category ?? 'healthcare');
  const [subcategory, setSubcategory] = useState(business?.subcategory ?? '');
  const [description, setDescription] = useState(business?.description ?? '');
  const [address, setAddress] = useState(business?.address ?? '');
  const [locality, setLocality] = useState(business?.locality ?? 'MP Nagar');
  const [latInput, setLatInput] = useState(business?.lat !== null && business?.lat !== undefined ? String(business.lat) : '');
  const [lngInput, setLngInput] = useState(business?.lng !== null && business?.lng !== undefined ? String(business.lng) : '');
  const [phone, setPhone] = useState(business?.phone ?? '');
  const [openingHours, setOpeningHours] = useState(
    typeof business?.opening_hours === 'string'
      ? business.opening_hours
      : business?.opening_hours
        ? Object.entries(business.opening_hours)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ')
        : ''
  );
  const [noShowGraceMinutes, setNoShowGraceMinutes] = useState(
    String(business?.no_show_grace_minutes ?? 5)
  );
  const canToggleLiveBooking = Boolean(business && business.is_verified && !isOsmListing(business));
  const [bookingEnabled, setBookingEnabled] = useState(
    canToggleLiveBooking ? (business?.supports_smartq_booking ?? false) : false
  );
  const [queuePaused, setQueuePaused] = useState(business?.queue_paused ?? false);
  const [priorityEnabled, setPriorityEnabled] = useState(business?.priority_enabled ?? true);
  const [priorityRatio, setPriorityRatio] = useState(
    clampPriorityRatio(business?.priority_ratio ?? DEFAULT_PRIORITY_RATIO)
  );
  const [publicDisplayEnabled, setPublicDisplayEnabled] = useState(
    business?.public_display_enabled ?? true
  );

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Services state
  const [services, setServices] = useState<BusinessServiceItem[]>([]);
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDuration, setNewServiceDuration] = useState('15');
  const [newServicePrice, setNewServicePrice] = useState('');
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [isAddingService, setIsAddingService] = useState(false);

  // Counters & staff assignment state
  const [counters, setCounters] = useState<BusinessCounterItem[]>([]);
  const [newCounterName, setNewCounterName] = useState('');
  const [newCounterNumber, setNewCounterNumber] = useState('');
  const [counterError, setCounterError] = useState<string | null>(null);
  const [counterSuccess, setCounterSuccess] = useState<string | null>(null);
  const [isAddingCounter, setIsAddingCounter] = useState(false);
  const [staffEmailByCounterId, setStaffEmailByCounterId] = useState<Record<string, string>>({});
  const [assigningCounterId, setAssigningCounterId] = useState<string | null>(null);

  // Sync form when selected business switches
  useEffect(() => {
    setName(business?.name ?? '');
    setSlug(business?.slug ?? '');
    setSlugManuallyEdited(Boolean(business?.slug));
    setCategory(business?.category ?? 'healthcare');
    setSubcategory(business?.subcategory ?? '');
    setDescription(business?.description ?? '');
    setAddress(business?.address ?? '');
    setLocality(business?.locality ?? 'MP Nagar');
    setLatInput(
      business?.lat !== null && business?.lat !== undefined ? String(business.lat) : ''
    );
    setLngInput(
      business?.lng !== null && business?.lng !== undefined ? String(business.lng) : ''
    );
    setPhone(business?.phone ?? '');
    setOpeningHours(
      typeof business?.opening_hours === 'string'
        ? business.opening_hours
        : business?.opening_hours
          ? Object.entries(business.opening_hours)
              .map(([k, v]) => `${k}: ${v}`)
              .join(', ')
          : ''
    );
    setNoShowGraceMinutes(String(business?.no_show_grace_minutes ?? 5));
    setBookingEnabled(
      business && business.is_verified && !isOsmListing(business)
        ? (business.supports_smartq_booking ?? false)
        : false
    );
    setQueuePaused(business?.queue_paused ?? false);
    setPriorityEnabled(business?.priority_enabled ?? true);
    setPriorityRatio(clampPriorityRatio(business?.priority_ratio ?? DEFAULT_PRIORITY_RATIO));
    setPublicDisplayEnabled(business?.public_display_enabled ?? true);
    setProfileMessage(null);
  }, [business]);

  const loadChildResources = useCallback(async (businessId: string) => {
    const [svcRes, ctrRes] = await Promise.all([
      ownerService.listServices(businessId),
      ownerService.listCounters(businessId),
    ]);
    if (!svcRes.error) setServices(svcRes.data ?? []);
    if (!ctrRes.error) setCounters(ctrRes.data ?? []);
  }, []);

  useEffect(() => {
    if (!business?.id) {
      setServices([]);
      setCounters([]);
      return;
    }
    void loadChildResources(business.id);
  }, [business?.id, loadChildResources]);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugManuallyEdited) {
      setSlug(slugifyBusinessName(value));
    }
  };

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user?.id) return;
    setProfileMessage(null);

    if (name.trim().length < 2) {
      setProfileMessage({ type: 'error', text: 'Business name must be at least 2 characters.' });
      return;
    }

    const finalSlug = slugifyBusinessName(slug || name);
    if (!finalSlug) {
      setProfileMessage({ type: 'error', text: 'Provide a valid URL slug for your shop QR link.' });
      return;
    }

    const parsedLat = latInput.trim() === '' ? null : Number(latInput.trim());
    const parsedLng = lngInput.trim() === '' ? null : Number(lngInput.trim());
    if (
      (latInput.trim() !== '' && (parsedLat === null || !Number.isFinite(parsedLat))) ||
      (lngInput.trim() !== '' && (parsedLng === null || !Number.isFinite(parsedLng)))
    ) {
      setProfileMessage({
        type: 'error',
        text: 'Latitude and longitude must be valid decimal numbers or left blank.',
      });
      return;
    }

    const grace = Number(noShowGraceMinutes);
    if (!Number.isFinite(grace) || grace < 1 || grace > 120) {
      setProfileMessage({
        type: 'error',
        text: 'No-show grace period must be between 1 and 120 minutes.',
      });
      return;
    }

    setIsSavingProfile(true);
    const result = await ownerService.saveBusinessProfile(user.id, business?.id ?? null, {
      name: name.trim(),
      slug: finalSlug,
      category,
      subcategory: subcategory.trim() || null,
      description: description.trim() || null,
      address: address.trim() || null,
      locality: locality || null,
      city: 'Bhopal',
      lat: parsedLat,
      lng: parsedLng,
      phone: phone.trim() || null,
      opening_hours: openingHours.trim() || null,
      no_show_grace_minutes: grace,
      booking_enabled: canToggleLiveBooking ? bookingEnabled : false,
      queue_paused: queuePaused,
      priority_enabled: priorityEnabled,
      priority_ratio: clampPriorityRatio(priorityRatio),
      public_display_enabled: publicDisplayEnabled,
    });
    setIsSavingProfile(false);

    if (result.error || !result.data) {
      setProfileMessage({
        type: 'error',
        text: result.error ?? 'Failed to save business profile.',
      });
      return;
    }

    onBusinessSaved(result.data);
    setProfileMessage({
      type: 'success',
      text: business ? 'Business profile updated in Supabase.' : 'Business profile created successfully.',
    });
  };

  const handleAddService = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!business?.id) return;
    setServiceError(null);

    if (newServiceName.trim().length < 2) {
      setServiceError('Enter a service name.');
      return;
    }

    const duration = Number(newServiceDuration);
    if (!Number.isFinite(duration) || duration < 1) {
      setServiceError('Estimated duration must be at least 1 minute.');
      return;
    }

    const price = newServicePrice.trim() === '' ? null : Number(newServicePrice.trim());
    if (newServicePrice.trim() !== '' && (price === null || !Number.isFinite(price) || price < 0)) {
      setServiceError('Price must be a valid non-negative number or left blank.');
      return;
    }

    setIsAddingService(true);
    const res = await ownerService.createService(business.id, {
      name: newServiceName.trim(),
      estimated_duration_minutes: duration,
      price,
    });
    setIsAddingService(false);

    if (res.error) {
      setServiceError(res.error);
      return;
    }

    setNewServiceName('');
    setNewServiceDuration('15');
    setNewServicePrice('');
    await loadChildResources(business.id);
  };

  const handleToggleService = async (svc: BusinessServiceItem) => {
    if (!business?.id) return;
    const res = await ownerService.toggleServiceActive(svc.id, !svc.is_active);
    if (res.error) {
      setServiceError(res.error);
      return;
    }
    await loadChildResources(business.id);
  };

  const handleDeleteService = async (serviceId: string) => {
    if (!business?.id) return;
    const res = await ownerService.deleteService(serviceId);
    if (res.error) {
      setServiceError(res.error);
      return;
    }
    await loadChildResources(business.id);
  };

  const handleAddCounter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!business?.id) return;
    setCounterError(null);

    if (newCounterName.trim().length < 1) {
      setCounterError('Enter a counter name (e.g. Reception Desk 1).');
      return;
    }

    setIsAddingCounter(true);
    const res = await ownerService.createCounter(business.id, {
      name: newCounterName.trim(),
      counter_number: newCounterNumber.trim() || null,
    });
    setIsAddingCounter(false);

    if (res.error) {
      setCounterError(res.error);
      return;
    }

    setNewCounterName('');
    setNewCounterNumber('');
    await loadChildResources(business.id);
  };

  const handleToggleCounter = async (counter: BusinessCounterItem) => {
    if (!business?.id) return;
    const res = await ownerService.toggleCounterActive(counter.id, !counter.is_active);
    if (res.error) {
      setCounterError(res.error);
      return;
    }
    await loadChildResources(business.id);
  };

  const handleDeleteCounter = async (counterId: string) => {
    if (!business?.id) return;
    const res = await ownerService.deleteCounter(counterId);
    if (res.error) {
      setCounterError(res.error);
      return;
    }
    await loadChildResources(business.id);
  };

  const handleApplyServiceTemplates = async () => {
    if (!business?.id) return;
    setServiceError(null);
    const existingNames = new Set(services.map((s) => s.name.trim().toLowerCase()));
    const templates = getCategoryServiceTemplates(category).filter(
      (tpl) => !existingNames.has(tpl.name.toLowerCase())
    );
    if (templates.length === 0) {
      setServiceError('All recommended templates for this category are already added.');
      return;
    }

    setIsAddingService(true);
    for (const tpl of templates) {
      await ownerService.createService(business.id, tpl);
    }
    setIsAddingService(false);
    await loadChildResources(business.id);
  };

  const handleAssignCounterStaff = async (counterId: string, clear = false) => {
    if (!business?.id) return;
    setCounterError(null);
    setCounterSuccess(null);
    const emailInput = clear ? null : (staffEmailByCounterId[counterId] ?? '').trim();
    if (!clear && !emailInput) {
      setCounterError('Enter a staff account email address to assign.');
      return;
    }

    setAssigningCounterId(counterId);
    const res = await ownerService.assignCounterStaff(business.id, counterId, emailInput);
    setAssigningCounterId(null);

    if (res.error) {
      setCounterError(res.error);
      return;
    }

    setCounterSuccess(
      clear
        ? 'Removed staff assignment from counter.'
        : `Assigned staff operator (${emailInput}) to counter.`
    );
    setStaffEmailByCounterId((prev) => ({ ...prev, [counterId]: '' }));
    await loadChildResources(business.id);
  };

  const onboardingChecklist = useMemo(
    () => buildOnboardingChecklist({ business, services, counters }),
    [business, services, counters]
  );

  const verificationReadiness = useMemo(
    () =>
      business
        ? evaluateBusinessVerificationReadiness({
            business,
            activeServicesCount: services.filter((s) => s.is_active).length,
            activeCountersCount: counters.filter((c) => c.is_active).length,
          })
        : null,
    [business, services, counters]
  );

  const localitiesWithoutAll = BHOPAL_LOCALITIES.filter((l) => l.id !== 'bhopal_center');

  return (
    <div className="space-y-8">
      {profileMessage ? (
        <StatusSurface
          tone={profileMessage.type === 'success' ? 'success' : 'error'}
          title={profileMessage.type === 'success' ? 'Saved' : 'Unable to save profile'}
          description={profileMessage.text}
        />
      ) : null}

      {/* Verification Status & Guided Onboarding Checklist */}
      {business ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="sq-glass-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                Verification &amp; Booking Status
              </h2>
              <span
                className={`text-xs font-bold capitalize ${
                  business.is_verified && business.supports_smartq_booking
                    ? 'text-[var(--sq-success-text)]'
                    : 'text-[var(--sq-warn-text)]'
                }`}
              >
                {business.status ?? 'pending'}
              </span>
            </div>
            <p className="text-xs text-[var(--sq-text-muted)] leading-relaxed">
              {business.is_verified && business.supports_smartq_booking
                ? 'Your business is verified and live for digital token booking and pickup orders.'
                : verificationReadiness && verificationReadiness.blockingReasons.length > 0
                  ? `Before an administrator approves live booking: ${verificationReadiness.blockingReasons.join(' · ')}.`
                  : 'Your business profile is ready for administrator verification review.'}
            </p>
            <div className="pt-1">
              <Link
                to="/account"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sq-accent)] hover:underline"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Manage Notification &amp; Push Preferences →</span>
              </Link>
            </div>
          </section>

          <section className="sq-glass-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">
                Guided Onboarding ({onboardingChecklist.completedCount}/{onboardingChecklist.totalCount})
              </h2>
              <span className="text-xs font-mono font-bold text-[var(--sq-accent)]">
                {onboardingChecklist.percentComplete}%
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-xs">
              {onboardingChecklist.steps.map((step) => (
                <li key={step.id} className="flex items-center gap-1.5">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      step.completed ? 'text-[var(--sq-success-text)]' : 'text-[var(--sq-text-subtle)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={
                      step.completed
                        ? 'text-[var(--sq-text-muted)] line-through'
                        : 'text-[var(--sq-text-strong)] font-medium'
                    }
                  >
                    {step.label}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {/* Shop Profile Form */}
      <section className="sq-glass-card p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-[var(--sq-text-strong)]">
            {business ? 'Business Profile & Queue Settings' : 'Create Your Business Profile'}
          </h2>
          <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
            Configure your public Bhopal listing details, queue controls, and no-show grace timer.
          </p>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="biz-name"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Shop / Business Name
              </label>
              <input
                id="biz-name"
                type="text"
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. City Care Clinic"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-slug"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Shop URL Slug (/shop/...)
              </label>
              <input
                id="biz-slug"
                type="text"
                required
                value={slug}
                onChange={(e) => {
                  setSlugManuallyEdited(true);
                  setSlug(e.target.value);
                }}
                placeholder="city-care-clinic"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-category"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Category
              </label>
              <select
                id="biz-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              >
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-subcategory"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Subcategory (Optional)
              </label>
              <input
                id="biz-subcategory"
                type="text"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                placeholder="e.g. Hospitals, Dental Clinic, Salon"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-locality"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Bhopal Locality
              </label>
              <select
                id="biz-locality"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              >
                {localitiesWithoutAll.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-phone"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Public Phone (Optional)
              </label>
              <input
                id="biz-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 755 000 0000"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="biz-address"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Street Address
              </label>
              <input
                id="biz-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Plot / Shop number, Zone, Road"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-lat"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Latitude (Optional — for Bhopal Live Map)
              </label>
              <input
                id="biz-lat"
                type="text"
                inputMode="decimal"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                placeholder="e.g. 23.2332"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-lng"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Longitude (Optional — for Bhopal Live Map)
              </label>
              <input
                id="biz-lng"
                type="text"
                inputMode="decimal"
                value={lngInput}
                onChange={(e) => setLngInput(e.target.value)}
                placeholder="e.g. 77.4343"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-hours"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Opening Hours (Optional)
              </label>
              <input
                id="biz-hours"
                type="text"
                value={openingHours}
                onChange={(e) => setOpeningHours(e.target.value)}
                placeholder="Mon-Sat 9:00 AM - 8:00 PM"
                className="sq-input w-full min-h-[44px] px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="biz-grace"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                No-Show Grace Period (Minutes)
              </label>
              <input
                id="biz-grace"
                type="number"
                min={1}
                max={120}
                value={noShowGraceMinutes}
                onChange={(e) => setNoShowGraceMinutes(e.target.value)}
                className="sq-input w-full min-h-[44px] px-3.5 py-2 font-mono text-sm tabular-nums"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="biz-desc"
                className="block text-xs font-semibold text-[var(--sq-text-strong)]"
              >
                Short Description (Optional)
              </label>
              <textarea
                id="biz-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly describe your services and walk-in instructions."
                className="sq-input w-full px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          {/* Operating Status & Temporary Closure Controls */}
          <div className="space-y-3 pt-3 border-t border-[var(--sq-border)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Operating Status &amp; Temporary Closure
                </p>
                <p className="text-xs text-[var(--sq-text-muted)]">
                  Quickly switch between open operations, a short queue pause, or temporary shop closure.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!canToggleLiveBooking}
                  onClick={() => {
                    setBookingEnabled(true);
                    setQueuePaused(false);
                  }}
                  aria-pressed={canToggleLiveBooking && bookingEnabled && !queuePaused}
                  className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    canToggleLiveBooking && bookingEnabled && !queuePaused
                      ? 'border-[var(--sq-success-border)] bg-[var(--sq-success-bg)] text-[var(--sq-success-text)]'
                      : 'border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)]'
                  }`}
                >
                  Open &amp; Live
                </button>
                <button
                  type="button"
                  disabled={!canToggleLiveBooking}
                  onClick={() => {
                    setBookingEnabled(true);
                    setQueuePaused(true);
                  }}
                  aria-pressed={canToggleLiveBooking && bookingEnabled && queuePaused}
                  className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    canToggleLiveBooking && bookingEnabled && queuePaused
                      ? 'border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] text-[var(--sq-warn-text)]'
                      : 'border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)]'
                  }`}
                >
                  Queue Paused
                </button>
                <button
                  type="button"
                  disabled={!canToggleLiveBooking}
                  onClick={() => {
                    setBookingEnabled(false);
                    setQueuePaused(true);
                  }}
                  aria-pressed={!canToggleLiveBooking || (!bookingEnabled && queuePaused)}
                  className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    canToggleLiveBooking && !bookingEnabled && queuePaused
                      ? 'border-[var(--sq-danger-border)] bg-[var(--sq-danger-bg)] text-[var(--sq-danger-text)]'
                      : 'border-[var(--sq-border)] bg-[var(--sq-surface-soft)] text-[var(--sq-text-muted)]'
                  }`}
                >
                  Temporarily Closed
                </button>
              </div>
            </div>

            {!canToggleLiveBooking ? (
              <p className="rounded-xl border border-[var(--sq-warn-border)] bg-[var(--sq-warn-bg)] px-3.5 py-2 text-xs text-[var(--sq-warn-text)]">
                {business && isOsmListing(business)
                  ? 'OpenStreetMap directory listings remain unverified and cannot enable digital booking.'
                  : 'New and pending businesses stay non-bookable by default until an administrator verifies your listing, services, and counters.'}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label
                className={`flex items-start gap-3 rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-3.5 ${
                  canToggleLiveBooking ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  checked={canToggleLiveBooking ? bookingEnabled : false}
                  disabled={!canToggleLiveBooking}
                  onChange={(e) => setBookingEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--sq-border-strong)] accent-[var(--sq-accent)] disabled:cursor-not-allowed"
                />
                <div>
                  <p className="text-sm font-semibold text-[var(--sq-text-strong)]">
                    Enable Digital Token Booking
                  </p>
                  <p className="text-xs text-[var(--sq-text-muted)]">
                    {canToggleLiveBooking
                      ? `Allow customers to book tokens via /shop/${slug || 'your-slug'}.`
                      : 'Locked until administrator verification is approved.'}
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface-soft)] p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={queuePaused}
                  onChange={(e) => setQueuePaused(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--sq-border-strong)] accent-[var(--sq-accent)]"
                />
                <div>
                  <p className="text-sm font-semibold text-[var(--sq-text-strong)]">Pause Queue</p>
                  <p className="text-xs text-[var(--sq-text-muted)]">
                    Temporarily hold new check-ins while preserving active tokens.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Phase 13: Senior Citizen Priority Policy Controls */}
          <div className="sq-pastel-lavender rounded-3xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HeartHandshake className="h-4 w-4 text-[var(--sq-accent-2)] shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[var(--sq-text-strong)]">
                  Senior Citizen Priority Queue Policy
                </h3>
              </div>
              <span className="text-xs font-semibold text-[var(--sq-accent-2)]">
                {describeFairSchedulingPolicy({ priorityEnabled, priorityRatio }, 'en')}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 items-start">
              <label className="flex items-start gap-3 rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={priorityEnabled}
                  onChange={(e) => setPriorityEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--sq-border-strong)] accent-[var(--sq-accent-2)]"
                />
                <div>
                  <p className="text-sm font-semibold text-[var(--sq-text-strong)]">
                    Enable Senior Citizen Priority Booking
                  </p>
                  <p className="text-xs text-[var(--sq-text-muted)]">
                    Allow elderly or priority-assisted customers to opt in while ensuring normal
                    customers are never starved.
                  </p>
                </div>
              </label>

              <div className="rounded-2xl border border-[var(--sq-border)] bg-[var(--sq-surface)] p-3.5 space-y-1.5">
                <label
                  htmlFor="biz-priority-ratio"
                  className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                >
                  Fair Scheduling Ratio (Priority Tokens per 1 Normal Token)
                </label>
                <select
                  id="biz-priority-ratio"
                  value={priorityRatio}
                  disabled={!priorityEnabled}
                  onChange={(e) => setPriorityRatio(clampPriorityRatio(Number(e.target.value)))}
                  className="sq-input w-full min-h-[42px] px-3 py-2 text-sm disabled:opacity-50"
                >
                  <option value={1}>1 priority token : 1 normal token</option>
                  <option value={2}>2 priority tokens : 1 normal token (Recommended)</option>
                  <option value={3}>3 priority tokens : 1 normal token</option>
                  <option value={4}>4 priority tokens : 1 normal token</option>
                  <option value={5}>5 priority tokens : 1 normal token</option>
                </select>
                <p className="text-[11px] text-[var(--sq-text-muted)]">
                  When either queue is empty, the other queue continues serving immediately.
                </p>
              </div>
            </div>
          </div>

          {/* Phase 15: Public Live Now Serving Display Toggle */}
          <div className="sq-pastel-teal rounded-3xl p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex items-start gap-3 cursor-pointer flex-1">
              <input
                type="checkbox"
                checked={publicDisplayEnabled}
                onChange={(e) => setPublicDisplayEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[var(--sq-border-strong)] accent-[var(--sq-accent)]"
              />
              <div>
                <p className="text-sm font-semibold text-[var(--sq-text-strong)] flex items-center gap-1.5">
                  <Monitor className="h-4 w-4 text-[var(--sq-accent)] shrink-0" aria-hidden="true" />
                  <span>Enable Public Live Now Serving Display</span>
                </p>
                <p className="text-xs text-[var(--sq-text-muted)]">
                  Publish a privacy-safe live queue screen at /live/{slug || 'your-slug'} showing
                  only token numbers and counter status (no customer personal details).
                </p>
              </div>
            </label>

            {business && publicDisplayEnabled ? (
              <Link
                to={
                  business.slug
                    ? `/live/${encodeURIComponent(business.slug)}`
                    : `/live/id/${encodeURIComponent(business.id)}`
                }
                className="sq-btn-secondary inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Monitor className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
                <span>Open Live Screen</span>
              </Link>
            ) : null}
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="sq-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>
                {isSavingProfile
                  ? 'Saving...'
                  : business
                    ? 'Save Business Profile'
                    : 'Create Business Profile'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Services Management */}
      {business ? (
        <section className="sq-glass-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sq-border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">Services</h2>
              <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
                Define services, average service duration (used for ETA calculations), and optional fees.
              </p>
            </div>
            <button
              type="button"
              disabled={isAddingService}
              onClick={() => void handleApplyServiceTemplates()}
              className="sq-btn-secondary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--sq-accent)]" aria-hidden="true" />
              <span>Add Recommended Templates</span>
            </button>
          </div>

          <div className="p-5 space-y-4">
            {serviceError ? (
              <p role="alert" className="text-xs text-[var(--sq-danger-text)]">
                {serviceError}
              </p>
            ) : null}

            <form
              onSubmit={handleAddService}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-end"
            >
              <div className="sm:col-span-5 space-y-1">
                <label
                  htmlFor="new-svc-name"
                  className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                >
                  Service Name
                </label>
                <input
                  id="new-svc-name"
                  type="text"
                  value={newServiceName}
                  onChange={(e) => setNewServiceName(e.target.value)}
                  placeholder="e.g. General Consultation"
                  className="sq-input w-full min-h-[42px] px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label
                  htmlFor="new-svc-dur"
                  className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                >
                  Est. Min
                </label>
                <input
                  id="new-svc-dur"
                  type="number"
                  min={1}
                  value={newServiceDuration}
                  onChange={(e) => setNewServiceDuration(e.target.value)}
                  className="sq-input w-full min-h-[42px] px-3 py-1.5 font-mono text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label
                  htmlFor="new-svc-price"
                  className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                >
                  Price (₹, Optional)
                </label>
                <input
                  id="new-svc-price"
                  type="number"
                  min={0}
                  step="any"
                  value={newServicePrice}
                  onChange={(e) => setNewServicePrice(e.target.value)}
                  placeholder="Optional"
                  className="sq-input w-full min-h-[42px] px-3 py-1.5 font-mono text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={isAddingService}
                  className="sq-btn-primary w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            </form>

            {services.length === 0 ? (
              <p className="text-sm text-[var(--sq-text-muted)] pt-2">No services added yet.</p>
            ) : (
              <div className="divide-y divide-[var(--sq-border)] border-t border-[var(--sq-border)]">
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--sq-text-strong)]">{svc.name}</p>
                      <p className="text-xs font-mono tabular-nums text-[var(--sq-text-muted)]">
                        {svc.estimated_duration_minutes ?? 10} min
                        {svc.fee_amount !== null ? ` · ₹${svc.fee_amount}` : ''}
                        {' · '}
                        {svc.is_active ? 'Active' : 'Inactive'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleService(svc)}
                        className="sq-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold"
                      >
                        {svc.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteService(svc.id)}
                        aria-label={`Delete ${svc.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--sq-border)] text-[var(--sq-text-muted)] hover:text-[var(--sq-danger-text)] hover:border-[var(--sq-danger-border)] transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* Counters Management */}
      {business ? (
        <section className="sq-glass-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--sq-border)]">
            <h2 className="text-sm font-bold text-[var(--sq-text-strong)]">Service Counters</h2>
            <p className="text-xs text-[var(--sq-text-muted)] mt-0.5">
              Active counters factor directly into estimated wait time calculations and customer calls.
            </p>
          </div>

          <div className="p-5 space-y-4">
            {counterError ? (
              <p role="alert" className="text-xs text-[var(--sq-danger-text)]">
                {counterError}
              </p>
            ) : null}
            {counterSuccess ? (
              <p role="status" className="text-xs font-semibold text-[var(--sq-success-text)]">
                {counterSuccess}
              </p>
            ) : null}

            <form
              onSubmit={handleAddCounter}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-end"
            >
              <div className="sm:col-span-6 space-y-1">
                <label
                  htmlFor="new-ctr-name"
                  className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                >
                  Counter Name
                </label>
                <input
                  id="new-ctr-name"
                  type="text"
                  value={newCounterName}
                  onChange={(e) => setNewCounterName(e.target.value)}
                  placeholder="e.g. Desk 1 / OPD Room A"
                  className="sq-input w-full min-h-[42px] px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <label
                  htmlFor="new-ctr-num"
                  className="block text-xs font-semibold text-[var(--sq-text-strong)]"
                >
                  Number / Code (Optional)
                </label>
                <input
                  id="new-ctr-num"
                  type="text"
                  value={newCounterNumber}
                  onChange={(e) => setNewCounterNumber(e.target.value)}
                  placeholder="e.g. C1"
                  className="sq-input w-full min-h-[42px] px-3 py-1.5 font-mono text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={isAddingCounter}
                  className="sq-btn-primary w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            </form>

            {counters.length === 0 ? (
              <p className="text-sm text-[var(--sq-text-muted)] pt-2">No counters configured yet.</p>
            ) : (
              <div className="divide-y divide-[var(--sq-border)] border-t border-[var(--sq-border)]">
                {counters.map((counter) => {
                  const isAssigning = assigningCounterId === counter.id;
                  return (
                    <div key={counter.id} className="py-3.5 space-y-2.5 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--sq-text-strong)]">
                            {counter.name}
                            {counter.counter_number ? ` (#${counter.counter_number})` : ''}
                          </p>
                          <p className="text-xs text-[var(--sq-text-muted)]">
                            {counter.is_active ? 'Active / Open' : 'Closed'}
                            {counter.operator_id
                              ? ` · Staff Assigned (${counter.operator_id.slice(0, 8)})`
                              : ' · No staff assigned'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleCounter(counter)}
                            className="sq-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold"
                          >
                            {counter.is_active ? 'Close' : 'Open'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCounter(counter.id)}
                            aria-label={`Delete ${counter.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--sq-border)] text-[var(--sq-text-muted)] hover:text-[var(--sq-danger-text)] hover:border-[var(--sq-danger-border)] transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {/* Staff Operator Assignment */}
                      <div className="flex flex-wrap items-center gap-2">
                        <label htmlFor={`staff-email-${counter.id}`} className="sr-only">
                          Staff email for {counter.name}
                        </label>
                        <input
                          id={`staff-email-${counter.id}`}
                          type="email"
                          value={staffEmailByCounterId[counter.id] ?? ''}
                          onChange={(e) =>
                            setStaffEmailByCounterId((prev) => ({
                              ...prev,
                              [counter.id]: e.target.value,
                            }))
                          }
                          placeholder="Assign staff account by email (role: staff)"
                          className="sq-input flex-1 min-w-[200px] min-h-[36px] px-3 py-1 text-xs"
                        />
                        <button
                          type="button"
                          disabled={isAssigning}
                          onClick={() => void handleAssignCounterStaff(counter.id, false)}
                          className="sq-btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isAssigning ? 'Saving...' : 'Assign Staff'}</span>
                        </button>
                        {counter.operator_id ? (
                          <button
                            type="button"
                            disabled={isAssigning}
                            onClick={() => void handleAssignCounterStaff(counter.id, true)}
                            className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--sq-border)] px-3 py-1 text-xs font-semibold text-[var(--sq-text-muted)] hover:text-[var(--sq-danger-text)] whitespace-nowrap"
                          >
                            Unassign
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
