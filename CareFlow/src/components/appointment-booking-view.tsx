"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Appointment,
  Clinic,
  Doctor,
  formatDay,
  getUserInitials,
  todayKey,
} from "@/lib/careflow-client";
import { DAY_LABELS, shiftDay, toDayKey } from "@/lib/format";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import styles from "./appointment-booking.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type BookingStep = 1 | 2 | 3;

type AvailabilitySlot = {
  time: string;
  available: boolean;
};

type AvailabilityResponse = {
  day: string;
  doctor: {
    id: string;
    name: string;
    specialty: string;
    avgConsultMinutes: number;
    clinic: { id: string; name: string };
  };
  slots: AvailabilitySlot[];
};

type BookedAppointment = Appointment & {
  clinicId?: string;
  doctorId?: string;
  patientId?: string;
};

const subscribeNoop = () => () => {};

function isValidDayKey(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  return toDayKey(parsed) === value;
}

function isValidTimeKey(value: string | null): value is string {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return false;
  const [hours, minutes] = value.split(":").map(Number);
  return (
    Number.isInteger(hours) &&
    Number.isInteger(minutes) &&
    hours >= 0 &&
    hours <= 23 &&
    minutes >= 0 &&
    minutes <= 59
  );
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatSlotTime(time: string): string {
  if (!isValidTimeKey(time)) return time;
  const [hours, minutes] = time.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${`${minutes}`.padStart(2, "0")} ${period}`;
}

function isSlotElapsed(day: string, time: string, today: string): boolean {
  if (day > today) return false;
  if (day < today) return true;
  if (!isValidTimeKey(time)) return true;
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();
  return timeToMinutes(time) <= currentMins;
}

function getMonthPair(dayKey: string): { year: number; month: number } {
  const date = new Date(`${dayKey}T00:00:00`);
  return { year: date.getFullYear(), month: date.getMonth() };
}

function buildMonthLabel(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

function buildBookingUrl(params: {
  clinicId: string;
  doctorId: string;
  date?: string;
  time?: string;
  step?: string;
}): string {
  const sp = new URLSearchParams();
  sp.set("clinicId", params.clinicId);
  sp.set("doctorId", params.doctorId);
  if (params.date) sp.set("date", params.date);
  if (params.time) sp.set("time", params.time);
  if (params.step) sp.set("step", params.step);
  return `/appointments/book?${sp.toString()}`;
}

export function AppointmentBookingView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, refreshPatient } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const today = useMemo(() => (mounted ? todayKey() : ""), [mounted]);

  const clinicIdParam = searchParams.get("clinicId")?.trim() ?? "";
  const doctorIdParam = searchParams.get("doctorId")?.trim() ?? "";
  const dateParam = searchParams.get("date")?.trim() ?? "";
  const timeParam = searchParams.get("time")?.trim() ?? "";
  const stepParam = searchParams.get("step")?.trim() ?? "";

  const hasMissingParams = !clinicIdParam || !doctorIdParam;

  const [clinicFetch, setClinicFetch] = useState<{
    id: string;
    clinic: Clinic | null;
    error: string;
  } | null>(null);

  const clinic = !hasMissingParams && clinicFetch?.id === clinicIdParam ? clinicFetch.clinic : null;
  const clinicLoading = !hasMissingParams && clinicFetch?.id !== clinicIdParam;
  const clinicError = hasMissingParams
    ? "Please select a clinic and doctor before scheduling an appointment."
    : clinicFetch?.id === clinicIdParam
      ? clinicFetch.error
      : "";

  const [selectedDateState, setSelectedDateState] = useState("");
  const [selectedSlotState, setSelectedSlotState] = useState<string | null>(null);
  const [calendarMonthState, setCalendarMonthState] = useState<{
    year: number;
    month: number;
  } | null>(null);

  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState("");
  const [slotsResolvedKey, setSlotsResolvedKey] = useState("");
  const [slotsRefreshNonce, setSlotsRefreshNonce] = useState(0);
  const [unavailableDates, setUnavailableDates] = useState<Set<string>>(() => new Set());

  const [step, setStep] = useState<BookingStep>(1);
  const [reason, setReason] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [confirmedAppointment, setConfirmedAppointment] = useState<BookedAppointment | null>(null);
  const [confirmedSlotTime, setConfirmedSlotTime] = useState("");

  const clinicReqRef = useRef(0);
  const availReqRef = useRef(0);
  const availAbortRef = useRef<AbortController | null>(null);
  const submitLockRef = useRef(false);
  const validatedKeyRef = useRef("");

  const doctor: Doctor | null = useMemo(() => {
    if (!clinic?.doctors || !doctorIdParam) return null;
    const match = clinic.doctors.find((d) => d.id === doctorIdParam);
    if (!match || match.isActive === false) return null;
    return match;
  }, [clinic, doctorIdParam]);

  const activeDaysOfWeek = useMemo(() => {
    if (!doctor?.schedules || doctor.schedules.length === 0) return null;
    const set = new Set<number>();
    for (const item of doctor.schedules) {
      if (item.isActive !== false) {
        set.add(item.dayOfWeek);
      }
    }
    return set;
  }, [doctor]);

  const isDateScheduleEligible = (dayKey: string) => {
    if (!activeDaysOfWeek || activeDaysOfWeek.size === 0) return true;
    const weekday = new Date(`${dayKey}T00:00:00`).getDay();
    return activeDaysOfWeek.has(weekday);
  };

  const defaultDate = useMemo(() => {
    if (!mounted || !today || !doctor) return "";
    if (isValidDayKey(dateParam) && dateParam >= today) {
      const weekday = new Date(`${dateParam}T00:00:00`).getDay();
      if (!activeDaysOfWeek || activeDaysOfWeek.size === 0 || activeDaysOfWeek.has(weekday)) {
        return dateParam;
      }
    }
    for (let offset = 0; offset < 30; offset += 1) {
      const candidate = shiftDay(today, offset);
      const weekday = new Date(`${candidate}T00:00:00`).getDay();
      if (!activeDaysOfWeek || activeDaysOfWeek.size === 0 || activeDaysOfWeek.has(weekday)) {
        return candidate;
      }
    }
    return today;
  }, [mounted, today, doctor, dateParam, activeDaysOfWeek]);

  const selectedDate = selectedDateState || defaultDate;
  const calendarMonth = useMemo(
    () => calendarMonthState ?? (selectedDate ? getMonthPair(selectedDate) : null),
    [calendarMonthState, selectedDate],
  );
  const selectedSlot =
    selectedSlotState !== null
      ? selectedSlotState
      : selectedDate && selectedDate === dateParam && isValidTimeKey(timeParam)
        ? timeParam
        : "";

  // Load clinic details from API based on clinicId query param
  useEffect(() => {
    if (!mounted || hasMissingParams) return;

    const reqId = ++clinicReqRef.current;
    const controller = new AbortController();

    fetch(`/api/clinics/${encodeURIComponent(clinicIdParam)}`, {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { clinic?: Clinic; error?: string };
        if (reqId !== clinicReqRef.current) return;
        if (!res.ok || !data.clinic) {
          setClinicFetch({
            id: clinicIdParam,
            clinic: null,
            error: data.error ?? "We couldn't find the selected clinic.",
          });
          return;
        }
        setClinicFetch({ id: clinicIdParam, clinic: data.clinic, error: "" });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || reqId !== clinicReqRef.current) return;
        setClinicFetch({
          id: clinicIdParam,
          clinic: null,
          error: err instanceof Error ? err.message : "Failed to load clinic details.",
        });
      });

    return () => {
      controller.abort();
    };
  }, [mounted, hasMissingParams, clinicIdParam]);

  // Fetch doctor availability for selectedDate with stale-request protection
  useEffect(() => {
    if (!mounted || !doctor || !selectedDate || confirmedAppointment) return;

    const docId = doctor.id;
    const dayKey = selectedDate;
    const controller = new AbortController();
    availAbortRef.current?.abort();
    availAbortRef.current = controller;
    const reqId = ++availReqRef.current;

    const timer = window.setTimeout(async () => {
      setSlotsLoading(true);
      setSlotsError("");

      try {
        const res = await fetch(
          `/api/doctors/${encodeURIComponent(docId)}/availability?day=${encodeURIComponent(dayKey)}`,
          {
            credentials: "same-origin",
            signal: controller.signal,
          },
        );
        const data = (await res.json().catch(() => ({}))) as Partial<AvailabilityResponse> & {
          error?: string;
        };
        if (reqId !== availReqRef.current) return;

        if (!res.ok) {
          setSlots([]);
          setSlotsError(data.error ?? "Unable to load available time slots for this date.");
          setSlotsResolvedKey(`${docId}:${dayKey}`);
          return;
        }

        const nextSlots = Array.isArray(data.slots) ? data.slots : [];
        setSlots(nextSlots);
        setSlotsResolvedKey(`${docId}:${dayKey}`);

        const openSlots = nextSlots.filter(
          (slot) => slot.available && !isSlotElapsed(dayKey, slot.time, today),
        );
        setUnavailableDates((prev) => {
          const next = new Set(prev);
          if (openSlots.length === 0) {
            next.add(dayKey);
          } else {
            next.delete(dayKey);
          }
          return next;
        });
      } catch (err: unknown) {
        if (controller.signal.aborted || reqId !== availReqRef.current) return;
        setSlots([]);
        setSlotsError(err instanceof Error ? err.message : "Failed to load availability.");
        setSlotsResolvedKey(`${docId}:${dayKey}`);
      } finally {
        if (reqId === availReqRef.current) {
          setSlotsLoading(false);
        }
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mounted, doctor, selectedDate, confirmedAppointment, today, slotsRefreshNonce]);

  // Revalidate URL deep-link / post-login selection once auth + slots finish loading
  const currentDeepLinkKey = `${clinicIdParam}:${doctorIdParam}:${dateParam}:${timeParam}:${stepParam}`;
  useEffect(() => {
    if (
      !mounted ||
      authLoading ||
      slotsLoading ||
      !doctor ||
      !selectedDate ||
      slotsResolvedKey !== `${doctor.id}:${selectedDate}` ||
      validatedKeyRef.current === currentDeepLinkKey
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      validatedKeyRef.current = currentDeepLinkKey;
      if (!selectedSlot) return;

      const match = slots.find(
        (slot) =>
          slot.time === selectedSlot && slot.available && !isSlotElapsed(selectedDate, slot.time, today),
      );

      if (!match) {
        setSelectedSlotState("");
        if (dateParam === selectedDate && timeParam === selectedSlot) {
          setStep(1);
          setBookingError(
            "Your previously selected time slot is no longer available. Please choose another time.",
          );
        }
        return;
      }

      if (stepParam === "2" && user?.role === "PATIENT") {
        setStep(2);
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    mounted,
    authLoading,
    slotsLoading,
    doctor,
    selectedDate,
    selectedSlot,
    slots,
    slotsResolvedKey,
    currentDeepLinkKey,
    today,
    dateParam,
    timeParam,
    stepParam,
    user,
  ]);

  const selectableTimes = useMemo(() => {
    const set = new Set<string>();
    for (const slot of slots) {
      if (slot.available && !isSlotElapsed(selectedDate, slot.time, today)) {
        set.add(slot.time);
      }
    }
    return set;
  }, [slots, selectedDate, today]);

  const selectedSlotValid = Boolean(selectedSlot && selectableTimes.has(selectedSlot));

  const slotGroups = useMemo(() => {
    const groups: { key: "morning" | "afternoon" | "evening"; label: string; items: AvailabilitySlot[] }[] =
      [
        { key: "morning", label: "Morning", items: [] },
        { key: "afternoon", label: "Afternoon", items: [] },
        { key: "evening", label: "Evening", items: [] },
      ];

    for (const slot of slots) {
      if (!isValidTimeKey(slot.time)) continue;
      const mins = timeToMinutes(slot.time);
      if (mins < 12 * 60) {
        groups[0].items.push(slot);
      } else if (mins < 17 * 60) {
        groups[1].items.push(slot);
      } else {
        groups[2].items.push(slot);
      }
    }

    return groups.filter((g) => g.items.length > 0);
  }, [slots]);

  const currentMonthBounds = useMemo(() => {
    if (!today) return null;
    const base = getMonthPair(today);
    const maxDate = new Date(base.year, base.month + 6, 1);
    return {
      minYear: base.year,
      minMonth: base.month,
      maxYear: maxDate.getFullYear(),
      maxMonth: maxDate.getMonth(),
    };
  }, [today]);

  const calendarCells = useMemo(() => {
    if (!calendarMonth) return [];
    const { year, month } = calendarMonth;
    const firstDay = new Date(year, month, 1);
    const leadingBlanks = firstDay.getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells: ({ type: "blank"; key: string } | { type: "day"; key: string; dayKey: string; labelNum: number })[] =
      [];

    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push({ type: "blank", key: `blank-${year}-${month}-${i}` });
    }
    for (let day = 1; day <= totalDays; day += 1) {
      const dayKey = `${year}-${`${month + 1}`.padStart(2, "0")}-${`${day}`.padStart(2, "0")}`;
      cells.push({ type: "day", key: dayKey, dayKey, labelNum: day });
    }
    return cells;
  }, [calendarMonth]);

  const canGoPrevMonth = Boolean(
    calendarMonth &&
      currentMonthBounds &&
      (calendarMonth.year > currentMonthBounds.minYear ||
        (calendarMonth.year === currentMonthBounds.minYear &&
          calendarMonth.month > currentMonthBounds.minMonth)),
  );

  const canGoNextMonth = Boolean(
    calendarMonth &&
      currentMonthBounds &&
      (calendarMonth.year < currentMonthBounds.maxYear ||
        (calendarMonth.year === currentMonthBounds.maxYear &&
          calendarMonth.month < currentMonthBounds.maxMonth)),
  );

  const handleShiftMonth = (delta: number) => {
    setCalendarMonthState((prev) => {
      const base = prev ?? calendarMonth;
      if (!base) return null;
      const d = new Date(base.year, base.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const handleSelectDate = (dayKey: string) => {
    if (dayKey < today || !isDateScheduleEligible(dayKey)) return;
    setBookingError("");
    setSlotsError("");
    if (dayKey !== selectedDate) {
      setSelectedSlotState("");
      setSelectedDateState(dayKey);
    }
  };

  const handleContinueToReview = () => {
    if (!clinic || !doctor || !selectedDate || !selectedSlotValid) return;
    setBookingError("");

    if (!user) {
      const returnTo = buildBookingUrl({
        clinicId: clinic.id,
        doctorId: doctor.id,
        date: selectedDate,
        time: selectedSlot,
        step: "2",
      });
      router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }

    if (user.role !== "PATIENT") {
      setBookingError("Clinic staff accounts cannot book patient appointments.");
      return;
    }

    setStep(2);
  };

  const handleConfirmBooking = async () => {
    if (!clinic || !doctor || !selectedDate || !selectedSlot || submitLockRef.current || submitting) {
      return;
    }

    if (!user) {
      const returnTo = buildBookingUrl({
        clinicId: clinic.id,
        doctorId: doctor.id,
        date: selectedDate,
        time: selectedSlot,
        step: "2",
      });
      router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }

    if (user.role !== "PATIENT") {
      setBookingError("Clinic staff accounts cannot book patient appointments.");
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setBookingError("");

    try {
      // Pre-submit availability revalidation before calling POST /api/appointments
      const checkRes = await fetch(
        `/api/doctors/${encodeURIComponent(doctor.id)}/availability?day=${encodeURIComponent(selectedDate)}`,
        { credentials: "same-origin" },
      );
      if (checkRes.ok) {
        const checkData = (await checkRes.json().catch(() => ({}))) as Partial<AvailabilityResponse>;
        const latestSlots = Array.isArray(checkData.slots) ? checkData.slots : [];
        const stillOpen = latestSlots.some(
          (slot) =>
            slot.time === selectedSlot && slot.available && !isSlotElapsed(selectedDate, slot.time, today),
        );
        if (!stillOpen) {
          setSlots(latestSlots);
          setSelectedSlotState("");
          setStep(1);
          setBookingError(
            "That time slot was just taken or has elapsed. Please select another available time.",
          );
          return;
        }
      }

      const response = await fetch("/api/appointments", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctorId: doctor.id,
          date: selectedDate,
          time: selectedSlot,
          reason: reason.trim() || undefined,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        appointment?: BookedAppointment;
        slot?: { time?: string };
        error?: string;
      };

      if (response.status === 401) {
        const returnTo = buildBookingUrl({
          clinicId: clinic.id,
          doctorId: doctor.id,
          date: selectedDate,
          time: selectedSlot,
          step: "2",
        });
        router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
        return;
      }

      if (!response.ok || response.status !== 201 || !data.appointment) {
        if (response.status === 409) {
          setSelectedSlotState("");
          setStep(1);
          setSlotsRefreshNonce((n) => n + 1);
        }
        setBookingError(data.error ?? "Could not confirm your appointment. Please try again.");
        return;
      }

      await refreshPatient();
      setConfirmedAppointment(data.appointment);
      setConfirmedSlotTime(data.slot?.time ?? selectedSlot);
      setStep(3);
    } catch (err: unknown) {
      setBookingError(
        err instanceof Error ? err.message : "Could not confirm your appointment. Please try again.",
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (!mounted || clinicLoading) {
    return (
      <section className={cx("ab-page")} aria-label="Book Appointment">
        <div className={cx("ab-container")}>
          <div className={cx("ab-header")}>
            <div className={cx("ab-skeleton-line")} style={{ width: 220, height: 14, marginBottom: 14 }} />
            <div className={cx("ab-skeleton-line")} style={{ width: 320, height: 34, marginBottom: 10 }} />
            <div className={cx("ab-skeleton-line")} style={{ width: 420, maxWidth: "100%", height: 18 }} />
          </div>
          <div className={cx("ab-layout")}>
            <div className={cx("ab-card")}>
              <div className={cx("ab-skeleton-line")} style={{ width: "45%", height: 22, marginBottom: 18 }} />
              <div className={cx("ab-slot-grid")}>
                <div className={cx("ab-skeleton-slot")} />
                <div className={cx("ab-skeleton-slot")} />
                <div className={cx("ab-skeleton-slot")} />
                <div className={cx("ab-skeleton-slot")} />
              </div>
            </div>
            <div className={cx("ab-card")}>
              <div className={cx("ab-skeleton-line")} style={{ width: "70%", height: 22, marginBottom: 14 }} />
              <div className={cx("ab-skeleton-line")} style={{ width: "90%", height: 16, marginBottom: 10 }} />
              <div className={cx("ab-skeleton-line")} style={{ width: "60%", height: 16 }} />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (clinicError || !clinic || !doctor) {
    return (
      <section className={cx("ab-page")} aria-label="Appointment Booking Unavailable">
        <div className={cx("ab-container")}>
          <div className={cx("ab-state-card")}>
            <div className={`${cx("ab-state-icon")} ${cx("ab-state-icon-error")}`}>
              <Icon name="calendar" size={28} />
            </div>
            <h1 className={cx("ab-state-title")}>
              {clinicError ? "Unable to Start Booking" : "Doctor Selection Unavailable"}
            </h1>
            <p className={cx("ab-state-desc")}>
              {clinicError ||
                "The requested doctor was not found at this clinic or is currently unavailable."}
            </p>
            <div className={cx("ab-state-actions")}>
              {clinic ? (
                <Link href={`/clinics/${clinic.id}`} className={cx("ab-btn-primary")}>
                  Back to Clinic
                </Link>
              ) : null}
              <Link
                href="/find-care"
                className={clinic ? cx("ab-btn-secondary") : cx("ab-btn-primary")}
              >
                Browse Clinics
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const effectiveStep: BookingStep = step === 3 && !confirmedAppointment ? 1 : step;

  return (
    <section className={cx("ab-page")} aria-label="Book Appointment">
      <div className={cx("ab-container")}>
        <div className={cx("ab-breadcrumb-row")}>
          <nav className={cx("ab-breadcrumb")} aria-label="Breadcrumb">
            <Link href="/find-care" className={cx("ab-breadcrumb-link")}>
              Find Care
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={`/clinics/${clinic.id}`} className={cx("ab-breadcrumb-link")}>
              {clinic.name}
            </Link>
            <span aria-hidden="true">/</span>
            <span className={cx("ab-breadcrumb-current")}>Book Appointment</span>
          </nav>

          {effectiveStep !== 3 ? (
            <Link href={`/clinics/${clinic.id}`} className={cx("ab-back-link")}>
              <span>← Back to Clinic</span>
            </Link>
          ) : null}
        </div>

        <header className={cx("ab-header")}>
          <h1 className={cx("ab-title")}>Book an Appointment</h1>
          <p className={cx("ab-subtitle")}>
            Schedule a confirmed consultation with {doctor.name} at {clinic.name}.
          </p>
        </header>

        <ol className={cx("ab-stepper")} aria-label="Booking steps">
          <li
            className={`${cx("ab-step")} ${
              effectiveStep === 1 ? cx("ab-step-current") : cx("ab-step-done")
            }`}
          >
            {effectiveStep === 2 ? (
              <button
                type="button"
                className={cx("ab-step-btn")}
                onClick={() => {
                  setBookingError("");
                  setStep(1);
                }}
              >
                <span className={cx("ab-step-badge")}>1</span>
                <span className={cx("ab-step-label")}>Select Date &amp; Time</span>
              </button>
            ) : (
              <>
                <span className={cx("ab-step-badge")}>1</span>
                <span className={cx("ab-step-label")}>Select Date &amp; Time</span>
              </>
            )}
          </li>

          <li
            className={`${cx("ab-step")} ${
              effectiveStep === 2
                ? cx("ab-step-current")
                : effectiveStep === 3
                  ? cx("ab-step-done")
                  : ""
            }`}
          >
            {effectiveStep === 1 && selectedSlotValid && user?.role === "PATIENT" ? (
              <button
                type="button"
                className={cx("ab-step-btn")}
                onClick={handleContinueToReview}
              >
                <span className={cx("ab-step-badge")}>2</span>
                <span className={cx("ab-step-label")}>Review Appointment</span>
              </button>
            ) : (
              <>
                <span className={cx("ab-step-badge")}>2</span>
                <span className={cx("ab-step-label")}>Review Appointment</span>
              </>
            )}
          </li>

          <li
            className={`${cx("ab-step")} ${effectiveStep === 3 ? cx("ab-step-current") : ""}`}
          >
            <span className={cx("ab-step-badge")}>3</span>
            <span className={cx("ab-step-label")}>Confirmation</span>
          </li>
        </ol>

        {effectiveStep === 3 && confirmedAppointment ? (
          <div className={cx("ab-confirm-card")}>
            <div className={cx("ab-confirm-head")}>
              <div className={cx("ab-success-icon")} aria-hidden="true">
                <Icon name="check" size={30} />
              </div>
              <h2 className={cx("ab-section-title")} style={{ marginBottom: 8 }}>
                Appointment Confirmed
              </h2>
              <p className={cx("ab-section-desc")} style={{ marginBottom: 12 }}>
                Your consultation has been scheduled. We look forward to seeing you.
              </p>
              <span className={cx("ab-status-pill")}>{confirmedAppointment.status}</span>
            </div>

            <div className={cx("ab-review-box")}>
              <dl className={cx("ab-review-grid")}>
                <div className={cx("ab-review-item")}>
                  <dt className={cx("ab-review-label")}>Reference ID</dt>
                  <dd className={cx("ab-review-val")}>{confirmedAppointment.id}</dd>
                </div>
                <div className={cx("ab-review-item")}>
                  <dt className={cx("ab-review-label")}>Doctor</dt>
                  <dd className={cx("ab-review-val")}>
                    {confirmedAppointment.doctor.name} ({confirmedAppointment.doctor.specialty})
                  </dd>
                </div>
                <div className={cx("ab-review-item")}>
                  <dt className={cx("ab-review-label")}>Clinic</dt>
                  <dd className={cx("ab-review-val")}>{confirmedAppointment.clinic.name}</dd>
                </div>
                <div className={cx("ab-review-item")}>
                  <dt className={cx("ab-review-label")}>Date &amp; Time</dt>
                  <dd className={cx("ab-review-val")}>
                    {formatDay(confirmedAppointment.day)} at{" "}
                    {formatSlotTime(confirmedSlotTime)}
                  </dd>
                </div>
                <div className={`${cx("ab-review-item")} ${cx("ab-review-item-full")}`}>
                  <dt className={cx("ab-review-label")}>Location</dt>
                  <dd className={cx("ab-review-val")}>
                    {confirmedAppointment.clinic.address}, {confirmedAppointment.clinic.city}
                  </dd>
                </div>
                {confirmedAppointment.reason ? (
                  <div className={`${cx("ab-review-item")} ${cx("ab-review-item-full")}`}>
                    <dt className={cx("ab-review-label")}>Reason for visit</dt>
                    <dd className={cx("ab-review-val")}>{confirmedAppointment.reason}</dd>
                  </div>
                ) : null}
              </dl>
            </div>

            <div className={cx("ab-actions")}>
              <Link href="/find-care" className={cx("ab-btn-secondary")}>
                Find More Clinics
              </Link>
              <Link href="/my-visits" className={cx("ab-btn-primary")}>
                View My Visits
              </Link>
            </div>
          </div>
        ) : (
          <div className={cx("ab-layout")}>
            <div className={cx("ab-main-col")}>
              {user?.role === "STAFF" ? (
                <div className={cx("ab-error-box")} role="alert">
                  <p>
                    You are signed in with a clinic staff account. Switch to a patient account to
                    book appointments.
                  </p>
                </div>
              ) : null}

              {bookingError ? (
                <div className={cx("ab-error-box")} role="alert">
                  <p>{bookingError}</p>
                </div>
              ) : null}

              {effectiveStep === 1 ? (
                <>
                  <div className={cx("ab-card")}>
                    <div className={cx("ab-section-head")}>
                      <h2 className={cx("ab-section-title")}>1. Select a Date</h2>
                      <p className={cx("ab-section-desc")}>
                        Choose an available day from {doctor.name}&apos;s schedule.
                      </p>
                    </div>

                    {calendarMonth ? (
                      <div className={cx("ab-calendar")} role="region" aria-label="Appointment Calendar">
                        <div className={cx("ab-cal-header")}>
                          <h3 className={cx("ab-cal-month")}>
                            {buildMonthLabel(calendarMonth.year, calendarMonth.month)}
                          </h3>
                          <div className={cx("ab-cal-nav-group")}>
                            <button
                              type="button"
                              className={cx("ab-cal-nav-btn")}
                              aria-label="Previous month"
                              disabled={!canGoPrevMonth}
                              onClick={() => handleShiftMonth(-1)}
                            >
                              ‹
                            </button>
                            <button
                              type="button"
                              className={cx("ab-cal-nav-btn")}
                              aria-label="Next month"
                              disabled={!canGoNextMonth}
                              onClick={() => handleShiftMonth(1)}
                            >
                              ›
                            </button>
                          </div>
                        </div>

                        <div className={cx("ab-cal-weekdays")} aria-hidden="true">
                          {DAY_LABELS.map((label) => (
                            <span key={label} className={cx("ab-cal-weekday")}>
                              {label}
                            </span>
                          ))}
                        </div>

                        <div className={cx("ab-cal-grid")}>
                          {calendarCells.map((cell) => {
                            if (cell.type === "blank") {
                              return <div key={cell.key} className={cx("ab-cal-spacer")} aria-hidden="true" />;
                            }

                            const isSelected = cell.dayKey === selectedDate;
                            const isPast = cell.dayKey < today;
                            const isToday = cell.dayKey === today;
                            const scheduleOk = isDateScheduleEligible(cell.dayKey);
                            const knownEmpty = !isSelected && unavailableDates.has(cell.dayKey);
                            const disabled = isPast || !scheduleOk || knownEmpty;

                            return (
                              <button
                                key={cell.key}
                                type="button"
                                disabled={disabled}
                                aria-label={formatDay(cell.dayKey)}
                                aria-pressed={isSelected}
                                className={`${cx("ab-cal-day")} ${
                                  isSelected ? cx("ab-cal-day-selected") : ""
                                } ${isToday ? cx("ab-cal-day-today") : ""}`}
                                onClick={() => handleSelectDate(cell.dayKey)}
                              >
                                {cell.labelNum}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className={cx("ab-card")}>
                    <div className={cx("ab-section-head")}>
                      <h2 className={cx("ab-section-title")}>2. Select a Time Slot</h2>
                      <p className={cx("ab-section-desc")}>
                        {selectedDate
                          ? `Available consultation times for ${formatDay(selectedDate)}.`
                          : "Choose a date above to view available times."}
                      </p>
                    </div>

                    {slotsLoading ? (
                      <div className={cx("ab-slot-grid")} aria-label="Loading time slots">
                        <div className={cx("ab-skeleton-slot")} />
                        <div className={cx("ab-skeleton-slot")} />
                        <div className={cx("ab-skeleton-slot")} />
                        <div className={cx("ab-skeleton-slot")} />
                        <div className={cx("ab-skeleton-slot")} />
                        <div className={cx("ab-skeleton-slot")} />
                      </div>
                    ) : slotsError ? (
                      <div className={cx("ab-error-box")} role="alert">
                        <p>{slotsError}</p>
                        <button
                          type="button"
                          className={cx("ab-edit-btn")}
                          onClick={() => setSlotsRefreshNonce((n) => n + 1)}
                        >
                          Retry
                        </button>
                      </div>
                    ) : selectableTimes.size === 0 ? (
                      <div className={cx("ab-empty-box")}>
                        <h3 className={cx("ab-empty-title")}>
                          No available appointments on this date.
                        </h3>
                        <p className={cx("ab-empty-desc")}>
                          Please select another date on the calendar to view open time slots.
                        </p>
                      </div>
                    ) : (
                      <div className={cx("ab-slot-groups")}>
                        {slotGroups.map((group) => (
                          <div key={group.key}>
                            <h3 className={cx("ab-slot-group-title")}>{group.label}</h3>
                            <div className={cx("ab-slot-grid")}>
                              {group.items.map((slot) => {
                                const expired = isSlotElapsed(selectedDate, slot.time, today);
                                const unavailable = !slot.available || expired;
                                const isSelected = !unavailable && selectedSlot === slot.time;

                                return (
                                  <button
                                    key={slot.time}
                                    type="button"
                                    disabled={unavailable}
                                    aria-pressed={isSelected}
                                    className={`${cx("ab-slot-btn")} ${
                                      isSelected ? cx("ab-slot-selected") : ""
                                    } ${unavailable ? cx("ab-slot-unavailable") : ""}`}
                                    onClick={() => {
                                      setBookingError("");
                                      setSelectedSlotState(slot.time);
                                    }}
                                  >
                                    {formatSlotTime(slot.time)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {!authLoading && !user ? (
                      <p className={cx("ab-notice")} style={{ marginTop: 20 }}>
                        You will be asked to sign in as a patient before reviewing and confirming
                        your booking. Your chosen date and time will stay selected.
                      </p>
                    ) : null}

                    <div className={`${cx("ab-actions")} ${cx("ab-actions-end")}`}>
                      <button
                        type="button"
                        className={cx("ab-btn-primary")}
                        disabled={
                          slotsLoading || !selectedSlotValid || user?.role === "STAFF"
                        }
                        onClick={handleContinueToReview}
                      >
                        <span>{!user ? "Sign In to Continue" : "Continue to Review"}</span>
                        <Icon name="arrow" size={18} />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className={cx("ab-card")}>
                  <div className={cx("ab-section-head")}>
                    <h2 className={cx("ab-section-title")}>Review Appointment</h2>
                    <p className={cx("ab-section-desc")}>
                      Confirm your doctor, date, time, and visit details before submitting.
                    </p>
                  </div>

                  <div className={cx("ab-review-stack")}>
                    <div className={cx("ab-review-box")}>
                      <div className={cx("ab-review-head")}>
                        <h3 className={cx("ab-review-title")}>Appointment Details</h3>
                        <button
                          type="button"
                          className={cx("ab-edit-btn")}
                          disabled={submitting}
                          onClick={() => {
                            setBookingError("");
                            setStep(1);
                          }}
                        >
                          Change Date &amp; Time
                        </button>
                      </div>
                      <dl className={cx("ab-review-grid")}>
                        <div className={cx("ab-review-item")}>
                          <dt className={cx("ab-review-label")}>Doctor</dt>
                          <dd className={cx("ab-review-val")}>{doctor.name}</dd>
                        </div>
                        <div className={cx("ab-review-item")}>
                          <dt className={cx("ab-review-label")}>Specialty</dt>
                          <dd className={cx("ab-review-val")}>{doctor.specialty}</dd>
                        </div>
                        <div className={cx("ab-review-item")}>
                          <dt className={cx("ab-review-label")}>Clinic</dt>
                          <dd className={cx("ab-review-val")}>{clinic.name}</dd>
                        </div>
                        <div className={cx("ab-review-item")}>
                          <dt className={cx("ab-review-label")}>Consultation Duration</dt>
                          <dd className={cx("ab-review-val")}>
                            ~{doctor.avgConsultMinutes} min
                          </dd>
                        </div>
                        <div className={cx("ab-review-item")}>
                          <dt className={cx("ab-review-label")}>Date</dt>
                          <dd className={cx("ab-review-val")}>
                            {selectedDate ? formatDay(selectedDate) : "—"}
                          </dd>
                        </div>
                        <div className={cx("ab-review-item")}>
                          <dt className={cx("ab-review-label")}>Time</dt>
                          <dd className={cx("ab-review-val")}>
                            {selectedSlot ? formatSlotTime(selectedSlot) : "—"}
                          </dd>
                        </div>
                        <div className={`${cx("ab-review-item")} ${cx("ab-review-item-full")}`}>
                          <dt className={cx("ab-review-label")}>Address</dt>
                          <dd className={cx("ab-review-val")}>
                            {clinic.address}, {clinic.city}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {user ? (
                      <div className={cx("ab-review-box")}>
                        <div className={cx("ab-review-head")}>
                          <h3 className={cx("ab-review-title")}>Patient Information</h3>
                        </div>
                        <dl className={cx("ab-review-grid")}>
                          <div className={cx("ab-review-item")}>
                            <dt className={cx("ab-review-label")}>Full Name</dt>
                            <dd className={cx("ab-review-val")}>{user.name}</dd>
                          </div>
                          <div className={cx("ab-review-item")}>
                            <dt className={cx("ab-review-label")}>Phone</dt>
                            <dd className={cx("ab-review-val")}>
                              {user.phone || "Not provided"}
                            </dd>
                          </div>
                          <div className={`${cx("ab-review-item")} ${cx("ab-review-item-full")}`}>
                            <dt className={cx("ab-review-label")}>Email</dt>
                            <dd className={cx("ab-review-val")}>{user.email}</dd>
                          </div>
                        </dl>
                      </div>
                    ) : null}

                    <div className={cx("ab-reason-field")}>
                      <label htmlFor="ab-reason-input" className={cx("ab-reason-label")}>
                        Reason for visit (optional)
                      </label>
                      <input
                        id="ab-reason-input"
                        type="text"
                        maxLength={300}
                        className={cx("ab-reason-input")}
                        placeholder="e.g., Follow-up consultation, annual checkup, recurring headache"
                        value={reason}
                        disabled={submitting}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className={cx("ab-actions")}>
                    <button
                      type="button"
                      className={cx("ab-btn-secondary")}
                      disabled={submitting}
                      onClick={() => {
                        setBookingError("");
                        setStep(1);
                      }}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className={cx("ab-btn-primary")}
                      disabled={submitting || !user || user.role !== "PATIENT"}
                      onClick={() => void handleConfirmBooking()}
                    >
                      <span>{submitting ? "Confirming Appointment…" : "Confirm Appointment"}</span>
                      <Icon name="check" size={18} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <aside className={cx("ab-side-col")} aria-label="Booking Summary">
              <div className={cx("ab-card")}>
                <div className={cx("ab-doctor-box")}>
                  <div className={cx("ab-avatar")} aria-hidden="true">
                    {getUserInitials(doctor.name) || "DR"}
                  </div>
                  <div>
                    <h2 className={cx("ab-doctor-name")}>{doctor.name}</h2>
                    <p className={cx("ab-doctor-spec")}>{doctor.specialty}</p>
                  </div>
                </div>

                <dl className={cx("ab-summary-list")}>
                  <div className={cx("ab-summary-row")}>
                    <dt>Clinic</dt>
                    <dd>{clinic.name}</dd>
                  </div>
                  <div className={cx("ab-summary-row")}>
                    <dt>Location</dt>
                    <dd>
                      {clinic.address}, {clinic.city}
                    </dd>
                  </div>
                  <div className={cx("ab-summary-row")}>
                    <dt>Date</dt>
                    <dd className={selectedDate ? "" : cx("ab-summary-muted")}>
                      {selectedDate ? formatDay(selectedDate) : "Select a date"}
                    </dd>
                  </div>
                  <div className={cx("ab-summary-row")}>
                    <dt>Time</dt>
                    <dd
                      className={
                        selectedSlotValid ? cx("ab-summary-highlight") : cx("ab-summary-muted")
                      }
                    >
                      {selectedSlotValid ? formatSlotTime(selectedSlot) : "Select a time slot"}
                    </dd>
                  </div>
                  <div className={cx("ab-summary-row")}>
                    <dt>Duration</dt>
                    <dd>~{doctor.avgConsultMinutes} min</dd>
                  </div>
                </dl>
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}
