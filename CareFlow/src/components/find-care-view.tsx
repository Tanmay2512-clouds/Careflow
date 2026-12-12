"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Clinic } from "@/lib/careflow-client";
import { Icon } from "@/components/careflow-ui";

export function FindCareView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const appliedQ = (searchParams.get("q") ?? "").trim();
  const appliedLocation = (searchParams.get("location") ?? searchParams.get("city") ?? "").trim();
  const appliedSpecialty = (searchParams.get("specialty") ?? "").trim();
  const appliedCityFilter = (searchParams.get("cityFilter") ?? "").trim();

  const [qDraft, setQDraft] = useState<{ key: string; value: string } | null>(null);
  const [locationDraft, setLocationDraft] = useState<{ key: string; value: string } | null>(null);
  const qInput = qDraft?.key === appliedQ ? qDraft.value : appliedQ;
  const locationInput = locationDraft?.key === appliedLocation ? locationDraft.value : appliedLocation;

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [allClinics, setAllClinics] = useState<Clinic[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const requestIdRef = useRef(0);

  const retryClinics = useCallback(async () => {
    const currentId = ++requestIdRef.current;
    setLoading(true);
    setLoadError(false);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("/api/clinics", {
        credentials: "same-origin",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error("Request failed");
      }
      const result = (await response.json()) as { clinics?: unknown };
      if (!result || !Array.isArray(result.clinics)) {
        throw new Error("Invalid directory response");
      }
      if (currentId !== requestIdRef.current) return;
      setAllClinics(result.clinics as Clinic[]);
      setLoadError(false);
    } catch {
      if (currentId !== requestIdRef.current) return;
      setLoadError(true);
    } finally {
      window.clearTimeout(timeout);
      if (currentId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let unmounted = false;
    const controller = new AbortController();
    const currentId = ++requestIdRef.current;
    const timeout = window.setTimeout(() => controller.abort(), 15000);

    fetch("/api/clinics", {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Request failed");
        const data = (await response.json()) as { clinics?: unknown };
        if (!data || !Array.isArray(data.clinics)) {
          throw new Error("Invalid directory response");
        }
        return data.clinics as Clinic[];
      })
      .then((clinicsList) => {
        if (unmounted || currentId !== requestIdRef.current) return;
        setAllClinics(clinicsList);
        setLoadError(false);
      })
      .catch(() => {
        if (unmounted || currentId !== requestIdRef.current) return;
        setLoadError(true);
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!unmounted && currentId === requestIdRef.current) {
          setLoading(false);
        }
      });

    return () => {
      unmounted = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const updateUrlParams = useCallback(
    (updates: { q?: string; location?: string; specialty?: string; cityFilter?: string }) => {
      const nextQ = (updates.q !== undefined ? updates.q : appliedQ).trim();
      const nextLocation = (updates.location !== undefined ? updates.location : appliedLocation).trim();
      const nextSpecialty = (updates.specialty !== undefined ? updates.specialty : appliedSpecialty).trim();
      const nextCityFilter = (updates.cityFilter !== undefined ? updates.cityFilter : appliedCityFilter).trim();

      const params = new URLSearchParams();
      if (nextQ) params.set("q", nextQ);
      if (nextLocation) params.set("location", nextLocation);
      if (nextSpecialty) params.set("specialty", nextSpecialty);
      if (nextCityFilter) params.set("cityFilter", nextCityFilter);

      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [appliedCityFilter, appliedLocation, appliedQ, appliedSpecialty, pathname, router],
  );

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateUrlParams({ q: qInput, location: locationInput });
  };

  const handleResetAll = () => {
    setQDraft(null);
    setLocationDraft(null);
    setMobileFiltersOpen(false);
    router.push(pathname, { scroll: false });
  };

  const handleClearSearch = () => {
    setQDraft(null);
    setLocationDraft(null);
    updateUrlParams({ q: "", location: "" });
  };

  const specialtyOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const clinic of allClinics) {
      for (const spec of clinic.specialties ?? []) {
        const clean = spec.trim();
        if (clean && !map.has(clean.toLowerCase())) {
          map.set(clean.toLowerCase(), clean);
        }
      }
      for (const doc of clinic.doctors ?? []) {
        const clean = doc.specialty?.trim();
        if (clean && !map.has(clean.toLowerCase())) {
          map.set(clean.toLowerCase(), clean);
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [allClinics]);

  const locationOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const clinic of allClinics) {
      const clean = clinic.city?.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [allClinics]);

  const filteredClinics = useMemo(() => {
    const qLower = appliedQ.toLowerCase();
    const locLower = appliedLocation.toLowerCase();
    const specLower = appliedSpecialty.toLowerCase();
    const cityFilterLower = appliedCityFilter.toLowerCase();

    return allClinics.filter((clinic) => {
      if (qLower) {
        const clinicNameMatch = clinic.name.toLowerCase().includes(qLower);
        const clinicSpecMatch = (clinic.specialties ?? []).some((s) => s.toLowerCase().includes(qLower));
        const doctorMatch = (clinic.doctors ?? []).some(
          (doc) =>
            doc.name.toLowerCase().includes(qLower) ||
            doc.specialty.toLowerCase().includes(qLower),
        );
        const addressFallbackMatch =
          clinic.address.toLowerCase().includes(qLower) ||
          clinic.city.toLowerCase().includes(qLower);

        if (!clinicNameMatch && !clinicSpecMatch && !doctorMatch && !addressFallbackMatch) {
          return false;
        }
      }

      if (locLower) {
        const cityMatch = clinic.city.toLowerCase().includes(locLower);
        const addressMatch = clinic.address.toLowerCase().includes(locLower);
        if (!cityMatch && !addressMatch) {
          return false;
        }
      }

      if (specLower) {
        const hasClinicSpec = (clinic.specialties ?? []).some((s) => s.toLowerCase() === specLower);
        const hasDocSpec = (clinic.doctors ?? []).some((d) => d.specialty.toLowerCase() === specLower);
        if (!hasClinicSpec && !hasDocSpec) {
          return false;
        }
      }

      if (cityFilterLower) {
        if (clinic.city.toLowerCase() !== cityFilterLower) {
          return false;
        }
      }

      return true;
    });
  }, [allClinics, appliedCityFilter, appliedLocation, appliedQ, appliedSpecialty]);

  const hasFilters = Boolean(appliedSpecialty || appliedCityFilter);
  const hasSearch = Boolean(appliedQ || appliedLocation);
  const hasAnyActiveCriteria = hasFilters || hasSearch;
  const hasFilterGroups = specialtyOptions.length > 0 || locationOptions.length > 0;
  const activeFilterCount = (appliedSpecialty ? 1 : 0) + (appliedCityFilter ? 1 : 0);

  const filterPanelContent = (
    <div className="fc-filters-inner">
      <div className="fc-filters-header">
        <h2 className="fc-filters-heading">Filters</h2>
        {hasFilters && (
          <button
            type="button"
            className="fc-clear-link"
            onClick={() => updateUrlParams({ specialty: "", cityFilter: "" })}
          >
            Clear All Filters
          </button>
        )}
      </div>

      {specialtyOptions.length > 0 && (
        <fieldset className="fc-filter-group">
          <legend className="fc-filter-legend">Medical specialty</legend>
          <div className="fc-filter-options">
            {specialtyOptions.map((spec) => {
              const selected = appliedSpecialty.toLowerCase() === spec.toLowerCase();
              return (
                <button
                  key={spec}
                  type="button"
                  aria-pressed={selected}
                  className={`fc-filter-option ${selected ? "fc-filter-option-active" : ""}`}
                  onClick={() => updateUrlParams({ specialty: selected ? "" : spec })}
                >
                  <span className="fc-filter-check" aria-hidden="true">
                    {selected && <Icon name="check" size={13} />}
                  </span>
                  <span>{spec}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {locationOptions.length > 0 && (
        <fieldset className="fc-filter-group">
          <legend className="fc-filter-legend">Location</legend>
          <div className="fc-filter-options">
            {locationOptions.map((town) => {
              const selected = appliedCityFilter.toLowerCase() === town.toLowerCase();
              return (
                <button
                  key={town}
                  type="button"
                  aria-pressed={selected}
                  className={`fc-filter-option ${selected ? "fc-filter-option-active" : ""}`}
                  onClick={() => updateUrlParams({ cityFilter: selected ? "" : town })}
                >
                  <span className="fc-filter-check" aria-hidden="true">
                    {selected && <Icon name="check" size={13} />}
                  </span>
                  <span>{town}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );

  return (
    <div className="fc-page">
      <div className="fc-container">
        <header className="fc-header">
          <h1 className="fc-title">Find Care</h1>
          <p className="fc-subtitle">
            Discover clinics, find doctors, and check appointment availability.
          </p>
        </header>

        <form className="fc-search-form" role="search" aria-label="Search clinics and doctors" onSubmit={handleSearchSubmit}>
          <label className="fc-search-field fc-search-field-query">
            <span className="fc-search-icon" aria-hidden="true">
              <Icon name="search" size={20} />
            </span>
            <input
              type="text"
              className="fc-search-input"
              value={qInput}
              onChange={(event) => setQDraft({ key: appliedQ, value: event.target.value })}
              placeholder="Search clinic, doctor or specialty"
              aria-label="Search clinic, doctor or specialty"
            />
          </label>

          <label className="fc-search-field fc-search-field-location">
            <span className="fc-search-icon" aria-hidden="true">
              <Icon name="pin" size={20} />
            </span>
            <input
              type="text"
              className="fc-search-input"
              value={locationInput}
              onChange={(event) => setLocationDraft({ key: appliedLocation, value: event.target.value })}
              placeholder="Enter city or location"
              aria-label="Enter city or location"
            />
          </label>

          <div className="fc-search-actions">
            {(qInput.trim() || locationInput.trim() || hasSearch) && (
              <button
                type="button"
                className="button button-outline fc-clear-btn"
                onClick={handleClearSearch}
                aria-label="Clear search"
              >
                <Icon name="close" size={16} />
                <span>Clear</span>
              </button>
            )}
            <button type="submit" className="button button-primary fc-submit-btn">
              <Icon name="search" size={18} />
              <span>Search</span>
            </button>
          </div>
        </form>

        {hasFilterGroups && (
          <div className="fc-mobile-filter-bar">
            <button
              type="button"
              className="button button-outline fc-mobile-filter-toggle"
              aria-expanded={mobileFiltersOpen}
              aria-controls="mobile-filter-panel"
              onClick={() => setMobileFiltersOpen((open) => !open)}
            >
              <Icon name="filter" size={18} />
              <span>
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </span>
            </button>
            {hasAnyActiveCriteria && (
              <button type="button" className="fc-clear-link" onClick={handleResetAll}>
                Clear All Filters
              </button>
            )}
          </div>
        )}

        {hasFilterGroups && mobileFiltersOpen && (
          <section
            id="mobile-filter-panel"
            className="fc-mobile-filter-panel"
            aria-label="Clinic filters"
          >
            {filterPanelContent}
          </section>
        )}

        <div className={`fc-layout ${!hasFilterGroups ? "fc-layout-single" : ""}`}>
          {hasFilterGroups && (
            <aside className="fc-sidebar" aria-label="Clinic filters">
              {filterPanelContent}
            </aside>
          )}

          <section className="fc-results-col" aria-label="Clinic search results">
            <div className="fc-results-summary" aria-live="polite">
              {loading ? (
                <>
                  <span className="sr-only">Loading clinics</span>
                  <div className="fc-skeleton-count" aria-hidden="true" />
                </>
              ) : (
                <span className="fc-result-count">
                  {loadError
                    ? "Directory unavailable"
                    : allClinics.length === 0
                      ? "0 clinics available"
                      : `${filteredClinics.length} ${filteredClinics.length === 1 ? "clinic" : "clinics"} found`}
                </span>
              )}

              {hasAnyActiveCriteria && (
                <div className="fc-active-chips">
                  {appliedQ && (
                    <button
                      type="button"
                      className="fc-chip"
                      onClick={() => updateUrlParams({ q: "" })}
                      aria-label={`Remove search query ${appliedQ}`}
                    >
                      <span>Search: {appliedQ}</span>
                      <Icon name="close" size={14} />
                    </button>
                  )}
                  {appliedLocation && (
                    <button
                      type="button"
                      className="fc-chip"
                      onClick={() => updateUrlParams({ location: "" })}
                      aria-label={`Remove location ${appliedLocation}`}
                    >
                      <span>Location: {appliedLocation}</span>
                      <Icon name="close" size={14} />
                    </button>
                  )}
                  {appliedSpecialty && (
                    <button
                      type="button"
                      className="fc-chip"
                      onClick={() => updateUrlParams({ specialty: "" })}
                      aria-label={`Remove specialty filter ${appliedSpecialty}`}
                    >
                      <span>Specialty: {appliedSpecialty}</span>
                      <Icon name="close" size={14} />
                    </button>
                  )}
                  {appliedCityFilter && (
                    <button
                      type="button"
                      className="fc-chip"
                      onClick={() => updateUrlParams({ cityFilter: "" })}
                      aria-label={`Remove city filter ${appliedCityFilter}`}
                    >
                      <span>City: {appliedCityFilter}</span>
                      <Icon name="close" size={14} />
                    </button>
                  )}
                  <button type="button" className="fc-clear-link" onClick={handleResetAll}>
                    Clear All Filters
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <div className="fc-card-stack" aria-busy="true" aria-label="Loading clinics">
                {[0, 1, 2].map((item) => (
                  <div className="fc-skeleton-card" key={item}>
                    <div className="fc-skeleton-main">
                      <div className="fc-skeleton-row">
                        <div className="fc-skeleton-line fc-skeleton-title" />
                        <div className="fc-skeleton-badge" />
                      </div>
                      <div className="fc-skeleton-line fc-skeleton-medium" />
                      <div className="fc-skeleton-line fc-skeleton-long" />
                      <div className="fc-skeleton-row">
                        <div className="fc-skeleton-tag" />
                        <div className="fc-skeleton-tag" />
                        <div className="fc-skeleton-tag" />
                      </div>
                    </div>
                    <div className="fc-skeleton-btn" />
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="fc-state-panel" role="alert">
                <div className="fc-state-icon fc-state-icon-error">
                  <Icon name="clock" size={28} />
                </div>
                <h2 className="fc-state-title">Unable to load clinics</h2>
                <p className="fc-state-desc">
                  We could not retrieve the clinic directory right now. Please try again.
                </p>
                <button type="button" className="button button-outline fc-state-btn" onClick={() => void retryClinics()}>
                  Retry
                </button>
              </div>
            ) : allClinics.length === 0 ? (
              <div className="fc-state-panel">
                <div className="fc-state-icon">
                  <Icon name="clinic" size={28} />
                </div>
                <h2 className="fc-state-title">No clinics available yet</h2>
                <p className="fc-state-desc">
                  Clinics will appear here as they join CareFlow. Please check back later.
                </p>
              </div>
            ) : filteredClinics.length === 0 ? (
              <div className="fc-state-panel">
                <div className="fc-state-icon">
                  <Icon name="search" size={28} />
                </div>
                <h2 className="fc-state-title">No clinics found</h2>
                <p className="fc-state-desc">
                  Try a different search or adjust your filters.
                </p>
                <button type="button" className="button button-outline fc-state-btn" onClick={handleResetAll}>
                  {hasSearch ? "Clear Search" : "Clear Filters"}
                </button>
              </div>
            ) : (
              <div className="fc-card-stack">
                {filteredClinics.map((clinic) => {
                  const doctors = clinic.doctors ?? [];
                  return (
                    <article className="fc-clinic-card" key={clinic.id} aria-label={clinic.name}>
                      <div className="fc-card-main">
                        <div className="fc-card-top">
                          <h2 className="fc-clinic-name">{clinic.name}</h2>
                          {typeof clinic.isOpenNow === "boolean" && (
                            <span className={`status-pill ${clinic.isOpenNow ? "status-active" : "status-muted"}`}>
                              {clinic.isOpenNow ? "Open now" : "Closed now"}
                            </span>
                          )}
                        </div>

                        <p className="fc-clinic-address">
                          <Icon name="pin" size={18} />
                          <span>
                            {clinic.address}, {clinic.city}
                          </span>
                        </p>

                        {clinic.description && (
                          <p className="fc-clinic-description">{clinic.description}</p>
                        )}

                        {clinic.specialties?.length > 0 && (
                          <div className="fc-specialties" aria-label="Available specialties">
                            {clinic.specialties.map((specialty) => (
                              <span className="specialty-badge" key={specialty}>
                                {specialty}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="fc-card-meta">
                          {doctors.length > 0 && (
                            <div className="fc-meta-item">
                              <Icon name="user" size={18} />
                              <span>
                                {doctors.slice(0, 3).map((d) => d.name).join(", ")}
                                {doctors.length > 3 ? ` +${doctors.length - 3} more` : ""}
                              </span>
                            </div>
                          )}
                          {clinic.openingTime && clinic.closingTime && (
                            <div className="fc-meta-item">
                              <Icon name="clock" size={18} />
                              <span>
                                Hours: {clinic.openingTime} – {clinic.closingTime}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="fc-card-aside">
                        <Link
                          href={`/clinics/${clinic.id}`}
                          className="button button-primary fc-view-btn"
                          onClick={() => {
                            try {
                              const query = searchParams.toString();
                              window.sessionStorage.setItem(
                                "careflow:findCareReturn",
                                query ? `/find-care?${query}` : "/find-care",
                              );
                            } catch {
                              // Ignore sessionStorage failures
                            }
                          }}
                        >
                          <span>View Clinic</span>
                          <Icon name="arrow" size={18} />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
