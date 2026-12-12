"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Clinic,
  Doctor,
  formatDay,
  formatWait,
  getUserInitials,
  Schedule,
  todayKey,
} from "@/lib/careflow-client";
import { DAY_LABELS, shiftDay } from "@/lib/format";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";

type AvailabilitySlot = {
  time: string;
  available: boolean;
};

type ClinicQueueSummary = {
  stats: {
    waiting: number;
    inConsultation: number;
    completed: number;
  };
  nowServingToken: string | null;
};

function currentMinutesOfDay(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

function timeStringToMinutes(time: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

function formatSlotTime(time: string): string {
  const mins = timeStringToMinutes(time);
  if (mins === null) return time;
  const hour24 = Math.floor(mins / 60);
  const minute = mins % 60;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${`${minute}`.padStart(2, "0")} ${period}`;
}

function computeOperatingStatus(openingTime?: string, closingTime?: string): boolean | null {
  if (!openingTime || !closingTime) return null;
  const openMins = timeStringToMinutes(openingTime);
  const closeMins = timeStringToMinutes(closingTime);
  if (openMins === null || closeMins === null) return null;
  const now = currentMinutesOfDay();
  return now >= openMins && now <= closeMins;
}

function sanitizeTelHref(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/(?!^\+)[^\d]/g, "");
  return cleaned.length >= 3 ? `tel:${cleaned}` : null;
}

function formatScheduleSummary(schedules?: Schedule[]): string[] {
  if (!schedules || schedules.length === 0) return [];
  const grouped = new Map<string, number[]>();
  for (const item of schedules) {
    if (item.isActive === false) continue;
    const range = `${item.startTime} – ${item.endTime}`;
    const list = grouped.get(range) ?? [];
    if (!list.includes(item.dayOfWeek)) {
      list.push(item.dayOfWeek);
    }
    grouped.set(range, list);
  }
  const lines: string[] = [];
  for (const [range, days] of grouped.entries()) {
    const sorted = [...days].sort((a, b) => a - b);
    const dayNames = sorted.map((d) => DAY_LABELS[d] ?? "").filter(Boolean);
    if (dayNames.length > 0) {
      lines.push(`${dayNames.join(", ")} · ${range}`);
    }
  }
  return lines;
}

function isSlotExpired(slotTime: string, selectedDate: string, today: string): boolean {
  if (selectedDate < today) return true;
  if (selectedDate > today) return false;
  const slotMins = timeStringToMinutes(slotTime);
  if (slotMins === null) return false;
  return slotMins <= currentMinutesOfDay();
}

function subscribeNoop() {
  return () => {};
}

function getFindCareReturnSnapshot(): string {
  try {
    const saved = window.sessionStorage.getItem("careflow:findCareReturn");
    return saved && saved.startsWith("/find-care") ? saved : "/find-care";
  } catch {
    return "/find-care";
  }
}

function getFindCareServerSnapshot(): string {
  return "/find-care";
}

export function ClinicDetailsView({ clinicId }: { clinicId: string }) {
  const { user, activeQueue } = useCareFlow();

  const findCareHref = useSyncExternalStore(
    subscribeNoop,
    getFindCareReturnSnapshot,
    getFindCareServerSnapshot,
  );
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [clinicLoading, setClinicLoading] = useState(true);
  const [clinicNotFound, setClinicNotFound] = useState(false);
  const [clinicError, setClinicError] = useState(false);
  const [clinicRetryKey, setClinicRetryKey] = useState(0);

  const [queueSummary, setQueueSummary] = useState<ClinicQueueSummary | null>(null);
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState(false);

  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [walkInDoctorId, setWalkInDoctorId] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => todayKey());
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");
  const [selectedSlot, setSelectedSlot] = useState("");

  const [postAuthMessage, setPostAuthMessage] = useState("");

  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const clinicReqIdRef = useRef(0);
  const queueReqIdRef = useRef(0);
  const availabilityReqIdRef = useRef(0);
  const availabilityAbortRef = useRef<AbortController | null>(null);
  const availabilitySectionRef = useRef<HTMLElement | null>(null);

  const loadQueueStatus = useCallback(async (showSpinner = true) => {
    const reqId = ++queueReqIdRef.current;
    if (showSpinner) {
      setQueueLoading(true);
      setQueueError(false);
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(`/api/clinics/${encodeURIComponent(clinicId)}/queue`, {
        credentials: "same-origin",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error("Queue status unavailable");
      }
      const data = (await response.json()) as {
        nowServing?: { tokenCode?: string }[];
        stats?: { waiting?: number; inConsultation?: number; completed?: number };
      };
      if (reqId !== queueReqIdRef.current) return;
      const nowServingToken =
        Array.isArray(data.nowServing) && data.nowServing.length > 0 && data.nowServing[0]?.tokenCode
          ? String(data.nowServing[0].tokenCode)
          : null;
      setQueueSummary({
        nowServingToken,
        stats: {
          waiting: typeof data.stats?.waiting === "number" ? data.stats.waiting : 0,
          inConsultation: typeof data.stats?.inConsultation === "number" ? data.stats.inConsultation : 0,
          completed: typeof data.stats?.completed === "number" ? data.stats.completed : 0,
        },
      });
      setQueueError(false);
    } catch {
      if (reqId !== queueReqIdRef.current) return;
      setQueueError(true);
    } finally {
      window.clearTimeout(timeout);
      if (reqId === queueReqIdRef.current) {
        setQueueLoading(false);
      }
    }
  }, [clinicId]);

  useEffect(() => {
    let unmounted = false;
    const reqId = ++clinicReqIdRef.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);

    fetch(`/api/clinics/${encodeURIComponent(clinicId)}`, {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) {
          return { notFound: true as const, clinic: null };
        }
        if (!response.ok) {
          throw new Error("Unable to load clinic");
        }
        const data = (await response.json()) as { clinic?: Clinic };
        if (!data || !data.clinic || !data.clinic.id) {
          throw new Error("Invalid clinic response");
        }
        return { notFound: false as const, clinic: data.clinic };
      })
      .then((res) => {
        if (unmounted || reqId !== clinicReqIdRef.current) return;
        if (res.notFound || !res.clinic) {
          setClinic(null);
          setClinicNotFound(true);
          setClinicError(false);
          return;
        }
        setClinic(res.clinic);
        const firstDoctorId = res.clinic.doctors?.[0]?.id ?? "";
        setSelectedDoctorId((prev) =>
          prev && res.clinic?.doctors?.some((d) => d.id === prev) ? prev : firstDoctorId,
        );
        setWalkInDoctorId((prev) =>
          prev && res.clinic?.doctors?.some((d) => d.id === prev) ? prev : firstDoctorId,
        );
        if (firstDoctorId) {
          setSlotsLoading(true);
          setSlotsError("");
        }
        setClinicNotFound(false);
        setClinicError(false);
        void loadQueueStatus(true);
      })
      .catch(() => {
        if (unmounted || reqId !== clinicReqIdRef.current) return;
        setClinic(null);
        setClinicError(true);
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!unmounted && reqId === clinicReqIdRef.current) {
          setClinicLoading(false);
        }
      });

    return () => {
      unmounted = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [clinicId, clinicRetryKey, loadQueueStatus]);

  const loadClinic = () => {
    setClinicLoading(true);
    setClinicNotFound(false);
    setClinicError(false);
    setClinicRetryKey((n) => n + 1);
  };

  const fetchAvailability = useCallback(
    async (doctorId: string, date: string, preserveSlotIfValid?: string, showSpinner = true) => {
      if (!doctorId || !date) {
        setSlots([]);
        setSlotsLoading(false);
        setSlotsError("");
        return;
      }

      const today = todayKey();
      if (date < today) {
        setSlots([]);
        setSlotsLoading(false);
        setSlotsError("Please select today or an upcoming date.");
        return;
      }

      if (availabilityAbortRef.current) {
        availabilityAbortRef.current.abort();
      }
      const controller = new AbortController();
      availabilityAbortRef.current = controller;
      const reqId = ++availabilityReqIdRef.current;

      if (showSpinner) {
        setSlotsLoading(true);
        setSlotsError("");
      }
      const timeout = window.setTimeout(() => controller.abort(), 15000);

      try {
        const response = await fetch(
          `/api/doctors/${encodeURIComponent(doctorId)}/availability?day=${encodeURIComponent(date)}`,
          {
            credentials: "same-origin",
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          throw new Error("Could not load available times right now.");
        }
        const data = (await response.json()) as { slots?: unknown };
        if (!data || !Array.isArray(data.slots)) {
          throw new Error("Invalid availability response.");
        }
        if (reqId !== availabilityReqIdRef.current) return;

        const nextSlots = (data.slots as AvailabilitySlot[]).filter(
          (slot) => slot && typeof slot.time === "string" && typeof slot.available === "boolean",
        );
        setSlots(nextSlots);
        setSlotsError("");

        if (preserveSlotIfValid) {
          const match = nextSlots.find((s) => s.time === preserveSlotIfValid);
          const stillValid =
            Boolean(match?.available) && !isSlotExpired(preserveSlotIfValid, date, todayKey());
          if (!stillValid) {
            setSelectedSlot("");
            setPostAuthMessage(
              "Your previously selected time slot is no longer available. Please choose another slot.",
            );
          }
        }
      } catch (err) {
        if (controller.signal.aborted && reqId !== availabilityReqIdRef.current) return;
        if (reqId !== availabilityReqIdRef.current) return;
        setSlots([]);
        setSlotsError(
          err instanceof Error && err.name !== "AbortError"
            ? err.message
            : "We could not load availability right now. Please try again.",
        );
        if (preserveSlotIfValid) {
          setSelectedSlot("");
        }
      } finally {
        window.clearTimeout(timeout);
        if (reqId === availabilityReqIdRef.current) {
          setSlotsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!clinic || !selectedDoctorId) return;
    let unmounted = false;
    const controller = new AbortController();
    availabilityAbortRef.current = controller;
    const reqId = ++availabilityReqIdRef.current;
    const timeout = window.setTimeout(() => controller.abort(), 15000);

    fetch(
      `/api/doctors/${encodeURIComponent(selectedDoctorId)}/availability?day=${encodeURIComponent(selectedDate)}`,
      {
        credentials: "same-origin",
        signal: controller.signal,
      },
    )
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Could not load available times right now.");
        }
        const data = (await response.json()) as { slots?: unknown };
        if (!data || !Array.isArray(data.slots)) {
          throw new Error("Invalid availability response.");
        }
        return (data.slots as AvailabilitySlot[]).filter(
          (slot) => slot && typeof slot.time === "string" && typeof slot.available === "boolean",
        );
      })
      .then((nextSlots) => {
        if (unmounted || reqId !== availabilityReqIdRef.current) return;
        setSlots(nextSlots);
        setSlotsError("");
      })
      .catch((err: unknown) => {
        if (unmounted || (controller.signal.aborted && reqId !== availabilityReqIdRef.current)) return;
        if (reqId !== availabilityReqIdRef.current) return;
        setSlots([]);
        setSlotsError(
          err instanceof Error && err.name !== "AbortError"
            ? err.message
            : "We could not load availability right now. Please try again.",
        );
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!unmounted && reqId === availabilityReqIdRef.current) {
          setSlotsLoading(false);
        }
      });

    return () => {
      unmounted = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [clinic, selectedDoctorId, selectedDate]);

  // Revalidate availability and queue after a guest authenticates
  useEffect(() => {
    const prevId = prevUserIdRef.current;
    const nextId = user?.id ?? null;
    if (prevId === nextId) return;
    prevUserIdRef.current = nextId;

    if (!nextId || !clinic) return;

    const timer = window.setTimeout(() => {
      void loadQueueStatus(false);
      if (user?.role === "PATIENT" && selectedDoctorId && selectedDate) {
        void fetchAvailability(selectedDoctorId, selectedDate, selectedSlot || undefined, false);
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [user, clinic, selectedDoctorId, selectedDate, selectedSlot, fetchAvailability, loadQueueStatus]);

  const doctors: Doctor[] = useMemo(() => clinic?.doctors ?? [], [clinic]);
  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) ?? null,
    [doctors, selectedDoctorId],
  );
  const selectedWalkInDoctor = useMemo(
    () => doctors.find((d) => d.id === walkInDoctorId) ?? selectedDoctor ?? doctors[0] ?? null,
    [doctors, walkInDoctorId, selectedDoctor],
  );

  const today = todayKey();
  const isOpenNow = useMemo(
    () => computeOperatingStatus(clinic?.openingTime, clinic?.closingTime),
    [clinic?.openingTime, clinic?.closingTime],
  );

  const enrichedSlots = useMemo(() => {
    return slots.map((slot) => {
      const expired = isSlotExpired(slot.time, selectedDate, today);
      const selectable = slot.available && !expired;
      return {
        ...slot,
        expired,
        selectable,
        statusLabel: selectable ? "Available" : expired ? "Expired" : "Booked",
      };
    });
  }, [slots, selectedDate, today]);

  const availableSlotCount = useMemo(
    () => enrichedSlots.filter((s) => s.selectable).length,
    [enrichedSlots],
  );

  const selectedSlotValid = useMemo(
    () => Boolean(selectedSlot) && enrichedSlots.some((s) => s.time === selectedSlot && s.selectable),
    [enrichedSlots, selectedSlot],
  );

  const patientActiveTokenHere = useMemo(() => {
    if (!clinic || !user || user.role !== "PATIENT") return null;
    return activeQueue.find((entry) => entry.clinic?.id === clinic.id) ?? null;
  }, [activeQueue, clinic, user]);

  const handleSelectDoctor = (doctorId: string, scrollToAvailability = false) => {
    setPostAuthMessage("");
    if (doctorId !== selectedDoctorId) {
      setSelectedSlot("");
      setSlotsLoading(true);
      setSlotsError("");
      setSelectedDoctorId(doctorId);
      setWalkInDoctorId(doctorId);
    }
    if (scrollToAvailability && availabilitySectionRef.current) {
      availabilitySectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleDateChange = (nextDate: string) => {
    setPostAuthMessage("");
    setSelectedSlot("");
    const normalized = !nextDate || nextDate < today ? today : nextDate;
    if (normalized !== selectedDate) {
      setSlotsLoading(true);
      setSlotsError("");
      setSelectedDate(normalized);
    }
  };

  if (clinicLoading) {
    return (
      <div className="cd-page">
        <div className="cd-container">
          <div className="cd-skeleton-breadcrumb" aria-hidden="true" />
          <div className="cd-layout" aria-busy="true" aria-label="Loading clinic details">
            <div className="cd-main-col">
              <div className="cd-card cd-skeleton-block">
                <div className="cd-skeleton-line cd-skeleton-heading" />
                <div className="cd-skeleton-line cd-skeleton-sub" />
                <div className="cd-skeleton-line cd-skeleton-body" />
              </div>
              <div className="cd-card cd-skeleton-block">
                <div className="cd-skeleton-line cd-skeleton-section" />
                <div className="cd-skeleton-line cd-skeleton-body" />
                <div className="cd-skeleton-line cd-skeleton-body" />
              </div>
              <div className="cd-card cd-skeleton-block">
                <div className="cd-skeleton-line cd-skeleton-section" />
                <div className="cd-skeleton-line cd-skeleton-body" />
              </div>
            </div>
            <aside className="cd-side-col" aria-hidden="true">
              <div className="cd-card cd-skeleton-block">
                <div className="cd-skeleton-line cd-skeleton-section" />
                <div className="cd-skeleton-line cd-skeleton-body" />
                <div className="cd-skeleton-btn" />
              </div>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  if (clinicNotFound) {
    return (
      <div className="cd-page">
        <div className="cd-container">
          <div className="cd-breadcrumb-row">
            <nav className="cd-breadcrumb" aria-label="Breadcrumb">
              <Link href={findCareHref} className="cd-breadcrumb-link">
                Find Care
              </Link>
              <span className="cd-breadcrumb-sep" aria-hidden="true">
                →
              </span>
              <span className="cd-breadcrumb-current" aria-current="page">
                Clinic not found
              </span>
            </nav>
            <Link href={findCareHref} className="cd-back-link">
              ← Back to Find Care
            </Link>
          </div>

          <div className="cd-state-panel">
            <div className="cd-state-icon">
              <Icon name="clinic" size={28} />
            </div>
            <h1 className="cd-state-title">Clinic not found</h1>
            <p className="cd-state-desc">
              This clinic may no longer be listed or the link may be invalid.
            </p>
            <Link href={findCareHref} className="button button-primary cd-state-btn">
              Return to Find Care
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (clinicError || !clinic) {
    return (
      <div className="cd-page">
        <div className="cd-container">
          <div className="cd-breadcrumb-row">
            <nav className="cd-breadcrumb" aria-label="Breadcrumb">
              <Link href={findCareHref} className="cd-breadcrumb-link">
                Find Care
              </Link>
              <span className="cd-breadcrumb-sep" aria-hidden="true">
                →
              </span>
              <span className="cd-breadcrumb-current" aria-current="page">
                Clinic unavailable
              </span>
            </nav>
            <Link href={findCareHref} className="cd-back-link">
              ← Back to Find Care
            </Link>
          </div>

          <div className="cd-state-panel" role="alert">
            <div className="cd-state-icon cd-state-icon-error">
              <Icon name="clock" size={28} />
            </div>
            <h1 className="cd-state-title">Unable to load clinic details</h1>
            <p className="cd-state-desc">
              We could not retrieve this clinic&apos;s information right now. Please try again.
            </p>
            <div className="cd-state-actions">
              <button
                type="button"
                className="button button-primary cd-state-btn"
                onClick={() => void loadClinic()}
              >
                Retry
              </button>
              <Link href={findCareHref} className="button button-outline cd-state-btn">
                Return to Find Care
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const telHref = sanitizeTelHref(clinic.phone);
  const waitingCount = queueSummary?.stats.waiting ?? clinic.today?.waiting ?? 0;
  const inConsultationCount = queueSummary?.stats.inConsultation ?? clinic.today?.inConsultation ?? 0;
  const nowServingToken = queueSummary?.nowServingToken ?? null;
  const isStaff = user?.role === "STAFF";
  const hasDoctors = doctors.length > 0;
  const canJoinQueue =
    hasDoctors && !queueError && (isOpenNow === null || isOpenNow) && !isStaff && !patientActiveTokenHere;

  const tomorrow = shiftDay(today, 1);
  const dayAfter = shiftDay(today, 2);

  return (
    <div className="cd-page">
      <div className="cd-container">
        <div className="cd-breadcrumb-row">
          <nav className="cd-breadcrumb" aria-label="Breadcrumb">
            <Link href={findCareHref} className="cd-breadcrumb-link">
              Find Care
            </Link>
            <span className="cd-breadcrumb-sep" aria-hidden="true">
              →
            </span>
            <span className="cd-breadcrumb-current" aria-current="page">
              {clinic.name}
            </span>
          </nav>
          <Link href={findCareHref} className="cd-back-link">
            ← Back to Find Care
          </Link>
        </div>

        <div className="cd-layout">
          <div className="cd-main-col">
            {/* Clinic Overview */}
            <section className="cd-card cd-overview" aria-labelledby="clinic-heading">
              <div className="cd-overview-top">
                <h1 id="clinic-heading" className="cd-clinic-title">
                  {clinic.name}
                </h1>
                {isOpenNow !== null && (
                  <span className={`status-pill ${isOpenNow ? "status-active" : "status-muted"}`}>
                    {isOpenNow ? "Open now" : "Closed now"}
                  </span>
                )}
              </div>

              <div className="cd-overview-meta">
                <span className="cd-meta-row">
                  <Icon name="pin" size={20} />
                  <span>
                    {clinic.address}, {clinic.city}
                  </span>
                </span>
                {clinic.openingTime && clinic.closingTime && (
                  <span className="cd-meta-row">
                    <Icon name="clock" size={20} />
                    <span>
                      Hours: {clinic.openingTime} – {clinic.closingTime}
                    </span>
                  </span>
                )}
                {clinic.phone && (
                  <span className="cd-meta-row">
                    <Icon name="phone" size={20} />
                    {telHref ? (
                      <a href={telHref} className="cd-tel-link">
                        {clinic.phone}
                      </a>
                    ) : (
                      <span>{clinic.phone}</span>
                    )}
                  </span>
                )}
              </div>

              {clinic.description && <p className="cd-description">{clinic.description}</p>}

              {clinic.specialties?.length > 0 && (
                <div className="cd-specialties" aria-label="Medical specialties">
                  {clinic.specialties.map((specialty) => (
                    <span className="specialty-badge" key={specialty}>
                      {specialty}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* Clinic Information */}
            <section className="cd-card" aria-labelledby="clinic-info-heading">
              <h2 id="clinic-info-heading" className="cd-section-heading">
                Clinic Information
              </h2>
              <dl className="cd-info-grid">
                <div className="cd-info-item">
                  <dt className="cd-info-label">Address</dt>
                  <dd className="cd-info-value">
                    {clinic.address}, {clinic.city}
                  </dd>
                </div>

                {clinic.phone && (
                  <div className="cd-info-item">
                    <dt className="cd-info-label">Contact Number</dt>
                    <dd className="cd-info-value">
                      {telHref ? (
                        <a href={telHref} className="cd-tel-link">
                          {clinic.phone}
                        </a>
                      ) : (
                        clinic.phone
                      )}
                    </dd>
                  </div>
                )}

                {clinic.openingTime && clinic.closingTime && (
                  <div className="cd-info-item">
                    <dt className="cd-info-label">Operating Hours</dt>
                    <dd className="cd-info-value">
                      {clinic.openingTime} – {clinic.closingTime}
                    </dd>
                  </div>
                )}

                {clinic.email && (
                  <div className="cd-info-item">
                    <dt className="cd-info-label">Email</dt>
                    <dd className="cd-info-value">
                      <a href={`mailto:${clinic.email}`} className="cd-tel-link">
                        {clinic.email}
                      </a>
                    </dd>
                  </div>
                )}

                {clinic.specialties?.length > 0 && (
                  <div className="cd-info-item cd-info-item-full">
                    <dt className="cd-info-label">Specialties</dt>
                    <dd className="cd-info-value">
                      <div className="cd-specialties">
                        {clinic.specialties.map((specialty) => (
                          <span className="specialty-badge" key={specialty}>
                            {specialty}
                          </span>
                        ))}
                      </div>
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {/* Available Doctors */}
            <section className="cd-card" aria-labelledby="doctors-heading">
              <div className="cd-section-head">
                <h2 id="doctors-heading" className="cd-section-heading">
                  Doctors at this clinic
                </h2>
                {hasDoctors && (
                  <span className="cd-count-pill">
                    {doctors.length} {doctors.length === 1 ? "doctor" : "doctors"}
                  </span>
                )}
              </div>

              {!hasDoctors ? (
                <div className="cd-inline-empty">
                  <p>No doctors are listed at this clinic yet.</p>
                </div>
              ) : (
                <div className="cd-doctor-list">
                  {doctors.map((doctor) => {
                    const isSelected = doctor.id === selectedDoctorId;
                    const scheduleLines = formatScheduleSummary(doctor.schedules);
                    const initials = getUserInitials(doctor.name.replace(/^Dr\.?\s+/i, "")) || "DR";
                    return (
                      <article
                        key={doctor.id}
                        className={`cd-doctor-card ${isSelected ? "cd-doctor-card-selected" : ""}`}
                        aria-label={doctor.name}
                      >
                        <div className="cd-doctor-main">
                          <div className="cd-doctor-avatar" aria-hidden="true">
                            {initials}
                          </div>
                          <div className="cd-doctor-info">
                            <div className="cd-doctor-title-row">
                              <h3 className="cd-doctor-name">{doctor.name}</h3>
                              {isSelected && <span className="cd-selected-badge">Selected</span>}
                            </div>
                            <p className="cd-doctor-specialty">
                              {doctor.specialty}
                              {doctor.qualification ? ` · ${doctor.qualification}` : ""}
                            </p>
                            {doctor.bio && <p className="cd-doctor-bio">{doctor.bio}</p>}
                            <div className="cd-doctor-meta">
                              <span className="cd-meta-row cd-meta-compact">
                                <Icon name="clock" size={16} />
                                <span>{doctor.avgConsultMinutes} min consultation</span>
                              </span>
                              {scheduleLines.length > 0 && (
                                <span className="cd-meta-row cd-meta-compact">
                                  <Icon name="calendar" size={16} />
                                  <span>{scheduleLines.join(" | ")}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="cd-doctor-actions"
                          style={{ display: "flex", flexDirection: "column", gap: "8px" }}
                        >
                          {!isStaff && (
                            <Link
                              href={`/appointments/book?clinicId=${encodeURIComponent(clinic.id)}&doctorId=${encodeURIComponent(doctor.id)}`}
                              className="button button-primary cd-doctor-btn"
                            >
                              <span>Book Appointment</span>
                              <Icon name="arrow" size={18} />
                            </Link>
                          )}
                          <button
                            type="button"
                            className={`button ${isSelected && isStaff ? "button-primary" : "button-outline"} cd-doctor-btn`}
                            onClick={() => handleSelectDoctor(doctor.id, true)}
                          >
                            <span>View Availability</span>
                            <Icon name="calendar" size={18} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Appointment Availability & Slot Selection */}
            <section
              ref={availabilitySectionRef}
              id="appointment-availability"
              className="cd-card"
              aria-labelledby="availability-heading"
            >
              <div className="cd-availability-header">
                <div>
                  <h2 id="availability-heading" className="cd-section-heading">
                    Appointment Availability
                  </h2>
                  {selectedDoctor ? (
                    <p className="cd-section-sub">
                      Showing times for <strong>{selectedDoctor.name}</strong> ({selectedDoctor.specialty})
                    </p>
                  ) : (
                    <p className="cd-section-sub">
                      Choose an available doctor to view appointment times.
                    </p>
                  )}
                </div>

                {selectedDoctor && (
                  <div className="cd-date-controls">
                    <label className="cd-date-field">
                      <span className="cd-info-label">Appointment Date</span>
                      <input
                        type="date"
                        className="cd-date-input"
                        value={selectedDate}
                        min={today}
                        onChange={(event) => handleDateChange(event.target.value)}
                      />
                    </label>
                    <div className="cd-quick-dates" role="group" aria-label="Quick date selection">
                      {[
                        { label: "Today", value: today },
                        { label: "Tomorrow", value: tomorrow },
                        { label: DAY_LABELS[new Date(`${dayAfter}T00:00:00`).getDay()] ?? "In 2 days", value: dayAfter },
                      ].map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          className={`cd-quick-date-btn ${selectedDate === item.value ? "cd-quick-date-btn-active" : ""}`}
                          onClick={() => handleDateChange(item.value)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {!selectedDoctor ? (
                <div className="cd-inline-empty">
                  <p>No doctors are available for online appointment scheduling right now.</p>
                </div>
              ) : slotsLoading ? (
                <div className="cd-slots-loading" aria-busy="true" aria-label="Loading available time slots">
                  <div className="cd-slots-grid">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                      <div className="cd-skeleton-slot" key={idx} />
                    ))}
                  </div>
                  <p className="cd-helper-text">Checking available time slots…</p>
                </div>
              ) : slotsError ? (
                <div className="cd-inline-error-box" role="alert">
                  <p>{slotsError}</p>
                  <button
                    type="button"
                    className="button button-outline cd-retry-inline-btn"
                    onClick={() => void fetchAvailability(selectedDoctor.id, selectedDate)}
                  >
                    Retry
                  </button>
                </div>
              ) : enrichedSlots.length === 0 ? (
                <div className="cd-inline-empty">
                  <p>
                    No appointment schedule is available on {formatDay(selectedDate)}. Try choosing
                    another date or joining the walk-in queue.
                  </p>
                </div>
              ) : (
                <>
                  <div className="cd-slot-legend" aria-label="Time slot availability summary">
                    <span className="cd-legend-summary">
                      {availableSlotCount} of {enrichedSlots.length}{" "}
                      {enrichedSlots.length === 1 ? "slot" : "slots"} available on {formatDay(selectedDate)}
                    </span>
                    <div className="cd-legend-items">
                      <span className="cd-legend-item">
                        <span className="cd-swatch cd-swatch-available" aria-hidden="true" />
                        Available
                      </span>
                      <span className="cd-legend-item">
                        <span className="cd-swatch cd-swatch-selected" aria-hidden="true" />
                        Selected
                      </span>
                      <span className="cd-legend-item">
                        <span className="cd-swatch cd-swatch-unavailable" aria-hidden="true" />
                        Unavailable
                      </span>
                    </div>
                  </div>

                  {availableSlotCount === 0 && (
                    <div className="cd-inline-empty cd-inline-empty-notice">
                      <p>
                        All scheduled slots for {formatDay(selectedDate)} are booked or expired. Please
                        select another date or join the walk-in queue.
                      </p>
                    </div>
                  )}

                  <div className="cd-slots-grid" role="group" aria-label={`Available slots on ${formatDay(selectedDate)}`}>
                    {enrichedSlots.map((slot) => {
                      const isSelected = slot.selectable && selectedSlot === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={!slot.selectable}
                          aria-pressed={isSelected}
                          aria-label={`${formatSlotTime(slot.time)} — ${
                            isSelected ? "Selected" : slot.statusLabel
                          }`}
                          className={`cd-slot-btn ${
                            isSelected
                              ? "cd-slot-selected"
                              : slot.selectable
                                ? "cd-slot-available"
                                : "cd-slot-unavailable"
                          }`}
                          onClick={() => {
                            if (!slot.selectable) return;
                            setPostAuthMessage("");
                            setSelectedSlot(slot.time);
                          }}
                        >
                          <span className="cd-slot-time">{formatSlotTime(slot.time)}</span>
                          {isSelected ? (
                            <span className="cd-slot-tag">
                              <Icon name="check" size={14} />
                              <span>Selected</span>
                            </span>
                          ) : !slot.selectable ? (
                            <span className="cd-slot-tag">{slot.statusLabel}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>

          {/* Sticky Secondary Column: Booking Summary + Separate Walk-in Queue */}
          <aside className="cd-side-col" aria-label="Booking and walk-in queue actions">
            <section className="cd-card cd-booking-card" aria-labelledby="booking-summary-heading">
              <h2 id="booking-summary-heading" className="cd-side-heading">
                Appointment Booking
              </h2>

              <dl className="cd-summary-list">
                <div className="cd-summary-row">
                  <dt>Clinic</dt>
                  <dd>{clinic.name}</dd>
                </div>
                <div className="cd-summary-row">
                  <dt>Doctor</dt>
                  <dd>{selectedDoctor ? selectedDoctor.name : "Not selected"}</dd>
                </div>
                <div className="cd-summary-row">
                  <dt>Date</dt>
                  <dd>{formatDay(selectedDate)}</dd>
                </div>
                <div className="cd-summary-row">
                  <dt>Time Slot</dt>
                  <dd className={selectedSlotValid ? "cd-summary-highlight" : "cd-summary-muted"}>
                    {selectedSlotValid ? formatSlotTime(selectedSlot) : "Select an available time"}
                  </dd>
                </div>
              </dl>

              {postAuthMessage && (
                <p className="cd-inline-notice" role="status">
                  {postAuthMessage}
                </p>
              )}

              {isStaff && (
                <p className="cd-helper-text">
                  Signed in as clinic staff. Patient account required to book appointments.
                </p>
              )}

              {selectedDoctor && !isStaff ? (
                <Link
                  href={`/appointments/book?clinicId=${encodeURIComponent(clinic.id)}&doctorId=${encodeURIComponent(selectedDoctor.id)}${selectedSlotValid ? `&date=${encodeURIComponent(selectedDate)}&time=${encodeURIComponent(selectedSlot)}` : ""}`}
                  className="button button-primary button-full cd-primary-cta"
                >
                  <span>Book Appointment</span>
                  <Icon name="arrow" size={18} />
                </Link>
              ) : (
                <button
                  type="button"
                  className="button button-primary button-full cd-primary-cta"
                  disabled
                >
                  <span>Book Appointment</span>
                  <Icon name="arrow" size={18} />
                </button>
              )}

              {!user && (
                <p className="cd-helper-text">
                  Continue to choose or confirm your time slot on the booking page.
                </p>
              )}
            </section>

            {/* Separate Walk-in Queue Card */}
            <section className="cd-card cd-queue-card" aria-labelledby="walkin-queue-heading">
              <div className="cd-queue-head">
                <h2 id="walkin-queue-heading" className="cd-side-heading">
                  Walk-in Queue
                </h2>
                {queueLoading ? (
                  <span className="status-pill status-muted">Checking…</span>
                ) : queueError ? (
                  <span className="status-pill status-muted">Unavailable</span>
                ) : !hasDoctors ? (
                  <span className="status-pill status-muted">Unavailable</span>
                ) : isOpenNow === false ? (
                  <span className="status-pill status-muted">Closed</span>
                ) : (
                  <span className="status-pill status-active">Open</span>
                )}
              </div>

              <p className="cd-queue-desc">
                Join the clinic&apos;s walk-in queue and track your visit status.
              </p>

              {queueLoading ? (
                <p className="cd-helper-text">Loading live queue availability…</p>
              ) : queueError ? (
                <div className="cd-inline-error-box" role="alert">
                  <p>Live queue details could not be loaded right now.</p>
                  <button
                    type="button"
                    className="button button-outline cd-retry-inline-btn"
                    onClick={() => void loadQueueStatus()}
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <dl className="cd-queue-stats">
                  <div className="cd-queue-stat-row">
                    <dt>Current serving token</dt>
                    <dd>{nowServingToken ?? "None currently serving"}</dd>
                  </div>
                  <div className="cd-queue-stat-row">
                    <dt>Patients waiting</dt>
                    <dd>{waitingCount}</dd>
                  </div>
                  {inConsultationCount > 0 && (
                    <div className="cd-queue-stat-row">
                      <dt>In consultation</dt>
                      <dd>{inConsultationCount}</dd>
                    </div>
                  )}
                  {patientActiveTokenHere && (
                    <div className="cd-queue-stat-row">
                      <dt>Estimated wait</dt>
                      <dd>{formatWait(patientActiveTokenHere.estimatedWaitMinutes)}</dd>
                    </div>
                  )}
                </dl>
              )}

              {patientActiveTokenHere ? (
                <div className="cd-active-token-box">
                  <p>
                    You hold active token <strong>{patientActiveTokenHere.tokenCode}</strong> (
                    {patientActiveTokenHere.status === "IN_CONSULTATION"
                      ? "Your turn"
                      : `Waiting`}
                    ).
                  </p>
                  <Link
                    href={`/queue/${encodeURIComponent(patientActiveTokenHere.id)}`}
                    className="button button-outline button-full cd-secondary-cta"
                  >
                    Track My Queue
                  </Link>
                </div>
              ) : (
                <>
                  {doctors.length > 1 && !isStaff && (
                    <label className="cd-reason-field">
                      <span className="cd-info-label">Preferred doctor for walk-in</span>
                      <select
                        className="cd-select-input"
                        value={selectedWalkInDoctor?.id ?? ""}
                        onChange={(event) => {
                          setWalkInDoctorId(event.target.value);
                        }}
                      >
                        {doctors.map((doc) => (
                          <option key={doc.id} value={doc.id}>
                            {doc.name} — {doc.specialty}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {doctors.length === 1 && !isStaff && (
                    <p className="cd-helper-text">
                      Doctor: <strong>{doctors[0].name}</strong>
                    </p>
                  )}

                  {!hasDoctors && (
                    <p className="cd-helper-text">
                      Walk-in queue requires an active doctor at this clinic.
                    </p>
                  )}

                  {hasDoctors && isOpenNow === false && (
                    <p className="cd-helper-text">
                      Walk-in check-in is closed outside operating hours ({clinic.openingTime} –{" "}
                      {clinic.closingTime}).
                    </p>
                  )}

                  {canJoinQueue ? (
                    <Link
                      href={`/queue/join?clinicId=${encodeURIComponent(clinic.id)}${selectedWalkInDoctor ? `&doctorId=${encodeURIComponent(selectedWalkInDoctor.id)}` : ""}`}
                      className="button button-outline button-full cd-secondary-cta"
                    >
                      <Icon name="clock" size={18} />
                      <span>Join Walk-in Queue</span>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="button button-outline button-full cd-secondary-cta"
                      disabled
                    >
                      <Icon name="clock" size={18} />
                      <span>Join Walk-in Queue</span>
                    </button>
                  )}
                </>
              )}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
