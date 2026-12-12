"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Doctor, getUserInitials } from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import { StaffConfirmModal } from "@/components/staff-shared";
import {
  buildDoctorUpdatePayload,
  dlCx,
  isDoctorScheduledToday,
  summarizeDoctorSchedule,
} from "@/components/doctor-helpers";

const subscribeNoop = () => () => {};

export function DoctorsListView() {
  const router = useRouter();
  const { user, authLoading } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const todayDow = useMemo(() => (mounted ? new Date().getDay() : -1), [mounted]);

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [specialtyFilter, setSpecialtyFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [availabilityFilter, setAvailabilityFilter] = useState("ALL");

  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Doctor | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reqRef = useRef(0);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fstaff%2Fdoctors");
      return;
    }
    if (user.role !== "STAFF") {
      router.replace("/");
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF") return;
    const reqId = ++reqRef.current;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setRefreshing(true);
      setLoadError("");
      try {
        const res = await fetch("/api/staff/doctors", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.replace("/login?returnTo=%2Fstaff%2Fdoctors");
          return;
        }
        if (res.status === 403) {
          router.replace("/");
          return;
        }
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? "Unable to load clinic doctors.");
        }
        const data = (await res.json()) as { doctors?: Doctor[] };
        if (reqId !== reqRef.current) return;
        setDoctors(Array.isArray(data.doctors) ? data.doctors : []);
      } catch (err: unknown) {
        if (controller.signal.aborted || reqId !== reqRef.current) return;
        setLoadError(err instanceof Error ? err.message : "Failed to load clinic doctors.");
      } finally {
        if (reqId === reqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mounted, authLoading, user, reloadTick, router]);

  const specialties = useMemo(
    () => Array.from(new Set(doctors.map((d) => d.specialty))).sort((a, b) => a.localeCompare(b)),
    [doctors],
  );

  const metrics = useMemo(() => {
    const total = doctors.length;
    const active = doctors.filter((d) => d.isActive !== false).length;
    const inactive = total - active;
    const availableToday =
      todayDow >= 0 ? doctors.filter((d) => isDoctorScheduledToday(d, todayDow)).length : 0;
    return { total, active, inactive, availableToday };
  }, [doctors, todayDow]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      specialtyFilter !== "ALL" ||
      statusFilter !== "ALL" ||
      availabilityFilter !== "ALL",
  );

  const filteredDoctors = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return doctors.filter((doc) => {
      const isDocActive = doc.isActive !== false;
      const availToday = todayDow >= 0 ? isDoctorScheduledToday(doc, todayDow) : false;

      if (term && !doc.name.toLowerCase().includes(term)) return false;
      if (specialtyFilter !== "ALL" && doc.specialty !== specialtyFilter) return false;
      if (statusFilter === "ACTIVE" && !isDocActive) return false;
      if (statusFilter === "INACTIVE" && isDocActive) return false;
      if (availabilityFilter === "TODAY" && !availToday) return false;
      if (availabilityFilter === "UNAVAILABLE" && availToday) return false;
      return true;
    });
  }, [doctors, searchQuery, specialtyFilter, statusFilter, availabilityFilter, todayDow]);

  const handleToggleActivation = async (doctor: Doctor, nextActive: boolean) => {
    if (busyId) return;
    setBusyId(doctor.id);
    setActionFeedback(null);
    try {
      const payload = buildDoctorUpdatePayload(doctor, { isActive: nextActive });
      await api(`/api/staff/doctors/${encodeURIComponent(doctor.id)}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setDeactivateTarget(null);
      setActionFeedback({
        type: "success",
        text: `${doctor.name} has been ${nextActive ? "activated" : "deactivated"}.`,
      });
      setReloadTick((n) => n + 1);
    } catch (err: unknown) {
      setActionFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : `Could not ${nextActive ? "activate" : "deactivate"} doctor.`,
      });
      setDeactivateTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  if (!mounted || authLoading || loading || !user || user.role !== "STAFF") {
    return (
      <section className={dlCx("dl-page")} aria-label="Doctors">
        <div className={dlCx("dl-container")}>
          <div className={dlCx("dl-header")}>
            <div>
              <div className={dlCx("dl-skeleton")} style={{ width: 180, height: 32, marginBottom: 8 }} />
              <div className={dlCx("dl-skeleton")} style={{ width: 340, maxWidth: "100%", height: 18 }} />
            </div>
          </div>
          <div className={dlCx("dl-stats-grid")}>
            <div className={dlCx("dl-stat-card")} style={{ height: 112 }} />
            <div className={dlCx("dl-stat-card")} style={{ height: 112 }} />
            <div className={dlCx("dl-stat-card")} style={{ height: 112 }} />
            <div className={dlCx("dl-stat-card")} style={{ height: 112 }} />
          </div>
          <div className={dlCx("dl-card")} style={{ height: 280 }} />
        </div>
      </section>
    );
  }

  return (
    <section className={dlCx("dl-page")} aria-label="Doctors">
      <div className={dlCx("dl-container")}>
        <header className={dlCx("dl-header")}>
          <div>
            <h1 className={dlCx("dl-title")}>Doctors</h1>
            <p className={dlCx("dl-subtitle")}>
              Manage your clinic&apos;s doctors, consultation schedules, and availability.
            </p>
          </div>

          <div className={dlCx("dl-header-actions")}>
            <button
              type="button"
              className={dlCx("dl-btn-secondary")}
              disabled={refreshing}
              onClick={() => setReloadTick((n) => n + 1)}
            >
              <Icon name="clock" size={16} />
              <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
            </button>
            <Link href="/staff/doctors/new" className={dlCx("dl-btn-primary")}>
              <Icon name="plus" size={16} />
              <span>Add Doctor</span>
            </Link>
          </div>
        </header>

        {actionFeedback ? (
          <div
            className={
              actionFeedback.type === "success"
                ? dlCx("dl-banner-success")
                : dlCx("dl-banner-error")
            }
            role={actionFeedback.type === "error" ? "alert" : "status"}
          >
            <p>{actionFeedback.text}</p>
            <button
              type="button"
              className={dlCx("dl-btn-small")}
              onClick={() => setActionFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {loadError ? (
          <div className={dlCx("dl-banner-error")} role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className={dlCx("dl-btn-small")}
              onClick={() => setReloadTick((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        ) : doctors.length === 0 ? (
          <div className={dlCx("dl-state-card")}>
            <div className={dlCx("dl-state-icon")} aria-hidden="true">
              <Icon name="user" size={28} />
            </div>
            <h2 className={dlCx("dl-state-title")}>No doctors added yet</h2>
            <p className={dlCx("dl-state-desc")}>
              Add your clinic&apos;s first doctor to manage consultation schedules and enable patient
              appointments.
            </p>
            <Link href="/staff/doctors/new" className={dlCx("dl-btn-primary")}>
              <Icon name="plus" size={16} />
              <span>Add Doctor</span>
            </Link>
          </div>
        ) : (
          <>
            {/* Summary Metrics */}
            <div className={dlCx("dl-stats-grid")} role="region" aria-label="Doctor summary metrics">
              <article className={dlCx("dl-stat-card")}>
                <div className={dlCx("dl-stat-top")}>
                  <span className={dlCx("dl-stat-label")}>Total Doctors</span>
                  <span className={dlCx("dl-stat-icon")} aria-hidden="true">
                    <Icon name="user" size={20} />
                  </span>
                </div>
                <p className={dlCx("dl-stat-val")}>{metrics.total}</p>
              </article>

              <article className={dlCx("dl-stat-card")}>
                <div className={dlCx("dl-stat-top")}>
                  <span className={dlCx("dl-stat-label")}>Available Today</span>
                  <span className={dlCx("dl-stat-icon")} aria-hidden="true">
                    <Icon name="calendar" size={20} />
                  </span>
                </div>
                <p className={dlCx("dl-stat-val")}>{metrics.availableToday}</p>
              </article>

              <article className={dlCx("dl-stat-card")}>
                <div className={dlCx("dl-stat-top")}>
                  <span className={dlCx("dl-stat-label")}>Active Doctors</span>
                  <span className={dlCx("dl-stat-icon")} aria-hidden="true">
                    <Icon name="check" size={20} />
                  </span>
                </div>
                <p className={dlCx("dl-stat-val")}>{metrics.active}</p>
              </article>

              <article className={dlCx("dl-stat-card")}>
                <div className={dlCx("dl-stat-top")}>
                  <span className={dlCx("dl-stat-label")}>Inactive Doctors</span>
                  <span className={dlCx("dl-stat-icon")} aria-hidden="true">
                    <Icon name="clock" size={20} />
                  </span>
                </div>
                <p className={dlCx("dl-stat-val")}>{metrics.inactive}</p>
              </article>
            </div>

            {/* Search & Filter Controls */}
            <section className={dlCx("dl-filter-card")} aria-label="Search and filter doctors">
              <div className={dlCx("dl-filter-grid")}>
                <label className={dlCx("dl-field")}>
                  <span className={dlCx("dl-label")}>Search Doctor</span>
                  <input
                    type="search"
                    className={dlCx("dl-input")}
                    placeholder="Search by doctor name"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </label>

                <label className={dlCx("dl-field")}>
                  <span className={dlCx("dl-label")}>Specialization</span>
                  <select
                    className={dlCx("dl-select")}
                    value={specialtyFilter}
                    onChange={(e) => setSpecialtyFilter(e.target.value)}
                  >
                    <option value="ALL">All Specializations</option>
                    {specialties.map((spec) => (
                      <option key={spec} value={spec}>
                        {spec}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={dlCx("dl-field")}>
                  <span className={dlCx("dl-label")}>Status</span>
                  <select
                    className={dlCx("dl-select")}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </label>

                <label className={dlCx("dl-field")}>
                  <span className={dlCx("dl-label")}>Today&apos;s Schedule</span>
                  <select
                    className={dlCx("dl-select")}
                    value={availabilityFilter}
                    onChange={(e) => setAvailabilityFilter(e.target.value)}
                  >
                    <option value="ALL">All</option>
                    <option value="TODAY">Scheduled Today</option>
                    <option value="UNAVAILABLE">Not Scheduled Today</option>
                  </select>
                </label>

                {hasActiveFilters ? (
                  <button
                    type="button"
                    className={dlCx("dl-btn-secondary")}
                    onClick={() => {
                      setSearchQuery("");
                      setSpecialtyFilter("ALL");
                      setStatusFilter("ALL");
                      setAvailabilityFilter("ALL");
                    }}
                  >
                    Clear Filters
                  </button>
                ) : null}
              </div>
            </section>

            {/* Doctor Directory Table */}
            <section className={dlCx("dl-card")} aria-label="Doctor directory">
              <div className={dlCx("dl-card-head")}>
                <h2 className={dlCx("dl-section-title")}>
                  Clinic Roster ({filteredDoctors.length})
                </h2>
              </div>

              {filteredDoctors.length === 0 ? (
                <div className={dlCx("dl-state-card")} style={{ padding: "36px 20px" }}>
                  <h3 className={dlCx("dl-state-title")}>No doctors match these filters</h3>
                  <p className={dlCx("dl-state-desc")}>
                    Try adjusting your search term, specialization, or status selection.
                  </p>
                  <button
                    type="button"
                    className={dlCx("dl-btn-secondary")}
                    onClick={() => {
                      setSearchQuery("");
                      setSpecialtyFilter("ALL");
                      setStatusFilter("ALL");
                      setAvailabilityFilter("ALL");
                    }}
                  >
                    Clear Filters
                  </button>
                </div>
              ) : (
                <div className={dlCx("dl-table-wrap")}>
                  <table className={dlCx("dl-table")}>
                    <thead>
                      <tr>
                        <th scope="col">Doctor</th>
                        <th scope="col">Specialization</th>
                        <th scope="col">Consultation Schedule</th>
                        <th scope="col">Availability</th>
                        <th scope="col">Status</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDoctors.map((doc) => {
                        const isDocActive = doc.isActive !== false;
                        const availToday =
                          todayDow >= 0 ? isDoctorScheduledToday(doc, todayDow) : false;

                        return (
                          <tr key={doc.id}>
                            <td>
                              <div className={dlCx("dl-doc-cell")}>
                                <span className={dlCx("dl-avatar")} aria-hidden="true">
                                  {getUserInitials(doc.name) || "DR"}
                                </span>
                                <div>
                                  <p className={dlCx("dl-doc-name")}>{doc.name}</p>
                                  <p className={dlCx("dl-doc-sub")}>
                                    {doc.qualification || `${doc.avgConsultMinutes} min visits`}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td>{doc.specialty}</td>
                            <td>{summarizeDoctorSchedule(doc.schedules)}</td>
                            <td>
                              {!isDocActive ? (
                                <span className={`${dlCx("dl-badge")} ${dlCx("dl-badge-inactive")}`}>
                                  Unavailable
                                </span>
                              ) : availToday ? (
                                <span className={`${dlCx("dl-badge")} ${dlCx("dl-badge-active")}`}>
                                  Available Today
                                </span>
                              ) : (
                                <span className={`${dlCx("dl-badge")} ${dlCx("dl-badge-warn")}`}>
                                  Off Today
                                </span>
                              )}
                            </td>
                            <td>
                              <span
                                className={`${dlCx("dl-badge")} ${
                                  isDocActive ? dlCx("dl-badge-active") : dlCx("dl-badge-inactive")
                                }`}
                              >
                                {isDocActive ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td>
                              <div className={dlCx("dl-actions-cell")}>
                                <Link
                                  href={`/staff/doctors/${doc.id}`}
                                  className={dlCx("dl-btn-small")}
                                >
                                  View Details
                                </Link>
                                <Link
                                  href={`/staff/doctors/${doc.id}?mode=edit`}
                                  className={dlCx("dl-btn-small")}
                                >
                                  Edit Doctor
                                </Link>
                                <Link
                                  href={`/staff/doctors/${doc.id}?tab=schedule`}
                                  className={dlCx("dl-btn-small")}
                                >
                                  Manage Schedule
                                </Link>
                                {isDocActive ? (
                                  <button
                                    type="button"
                                    className={dlCx("dl-btn-danger-small")}
                                    disabled={Boolean(busyId)}
                                    onClick={() => setDeactivateTarget(doc)}
                                  >
                                    Deactivate
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className={dlCx("dl-btn-small")}
                                    disabled={Boolean(busyId)}
                                    onClick={() => void handleToggleActivation(doc, true)}
                                  >
                                    {busyId === doc.id ? "Activating…" : "Activate"}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {deactivateTarget ? (
          <StaffConfirmModal
            title="Deactivate this doctor?"
            description={`Review the impact on future appointment availability before continuing. Deactivating ${deactivateTarget.name} removes them from future patient appointment booking and walk-in queues while preserving existing appointments.`}
            confirmLabel="Deactivate Doctor"
            busy={busyId === deactivateTarget.id}
            onConfirm={() => void handleToggleActivation(deactivateTarget, false)}
            onClose={() => setDeactivateTarget(null)}
          />
        ) : null}
      </div>
    </section>
  );
}
