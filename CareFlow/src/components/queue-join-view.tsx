"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Clinic,
  Doctor,
  formatTime,
  formatWait,
  QueueEntry,
  todayKey,
} from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/queue-join.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type PublicClinicQueueResponse = {
  clinic?: { id: string; name: string };
  day?: string;
  nowServing?: { tokenCode?: string }[];
  stats?: {
    waiting?: number;
    inConsultation?: number;
    completed?: number;
  };
};

type QueueJoinResult = {
  entry: {
    id: string;
    tokenNumber: number;
    tokenCode: string;
    status: string;
    joinedAt: string;
    doctor?: { id: string; name: string; specialty: string; avgConsultMinutes: number };
  };
  position: number;
  estimatedWaitMinutes: number;
};

const subscribeNoop = () => () => {};

function computeOperatingStatus(openingTime?: string, closingTime?: string): boolean | null {
  if (!openingTime || !closingTime) return null;
  if (!/^\d{2}:\d{2}$/.test(openingTime) || !/^\d{2}:\d{2}$/.test(closingTime)) return null;
  const [oh, om] = openingTime.split(":").map(Number);
  const [ch, cm] = closingTime.split(":").map(Number);
  const now = new Date();
  const current = now.getHours() * 60 + now.getMinutes();
  const openMins = oh * 60 + om;
  const closeMins = ch * 60 + cm;
  if (closeMins >= openMins) {
    return current >= openMins && current <= closeMins;
  }
  return current >= openMins || current <= closeMins;
}

function buildQueueJoinUrl(clinicId: string, doctorId?: string, step?: "review"): string {
  const sp = new URLSearchParams();
  sp.set("clinicId", clinicId);
  if (doctorId) sp.set("doctorId", doctorId);
  if (step) sp.set("step", step);
  return `/queue/join?${sp.toString()}`;
}

export function QueueJoinView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, activeQueue, refreshPatient } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const clinicIdParam = searchParams.get("clinicId")?.trim() ?? "";
  const doctorIdParam = searchParams.get("doctorId")?.trim() ?? "";
  const stepParam = searchParams.get("step")?.trim() ?? "";
  const hasMissingClinic = !clinicIdParam;

  const [clinicFetch, setClinicFetch] = useState<{
    id: string;
    clinic: Clinic | null;
    error: string;
  } | null>(null);

  const [queueFetch, setQueueFetch] = useState<{
    clinicId: string;
    loading: boolean;
    error: boolean;
    waiting: number;
    inConsultation: number;
    nowServingToken: string | null;
  } | null>(null);
  const [queueRefreshNonce, setQueueRefreshNonce] = useState(0);

  const [selectedDoctorIdState, setSelectedDoctorIdState] = useState("");
  const [stepOverride, setStepOverride] = useState<"select" | "review" | null>(null);
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmedResult, setConfirmedResult] = useState<QueueJoinResult | null>(null);
  const [conflictEntryId, setConflictEntryId] = useState<string | null>(null);

  const clinicReqRef = useRef(0);
  const queueReqRef = useRef(0);
  const submitLockRef = useRef(false);

  const clinic = !hasMissingClinic && clinicFetch?.id === clinicIdParam ? clinicFetch.clinic : null;
  const clinicLoading = !hasMissingClinic && clinicFetch?.id !== clinicIdParam;
  const clinicError = hasMissingClinic
    ? "Please select a clinic before joining a walk-in queue."
    : clinicFetch?.id === clinicIdParam
      ? clinicFetch.error
      : "";

  const doctors: Doctor[] = useMemo(
    () => (clinic?.doctors ?? []).filter((d) => d.isActive !== false),
    [clinic],
  );

  const selectedDoctor: Doctor | null = useMemo(() => {
    if (doctors.length === 0) return null;
    if (selectedDoctorIdState) {
      const explicit = doctors.find((d) => d.id === selectedDoctorIdState);
      if (explicit) return explicit;
    }
    if (doctorIdParam) {
      const fromUrl = doctors.find((d) => d.id === doctorIdParam);
      if (fromUrl) return fromUrl;
    }
    return doctors[0];
  }, [doctors, selectedDoctorIdState, doctorIdParam]);

  const queueState =
    queueFetch?.clinicId === clinicIdParam
      ? queueFetch
      : {
          clinicId: clinicIdParam,
          loading: !hasMissingClinic,
          error: false,
          waiting: 0,
          inConsultation: 0,
          nowServingToken: null,
        };

  // Fetch clinic details
  useEffect(() => {
    if (!mounted || hasMissingClinic) return;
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
  }, [mounted, hasMissingClinic, clinicIdParam]);

  // Fetch live public clinic queue metrics
  useEffect(() => {
    if (!mounted || hasMissingClinic) return;
    const reqId = ++queueReqRef.current;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setQueueFetch((prev) => ({
        clinicId: clinicIdParam,
        loading: true,
        error: false,
        waiting: prev?.clinicId === clinicIdParam ? prev.waiting : 0,
        inConsultation: prev?.clinicId === clinicIdParam ? prev.inConsultation : 0,
        nowServingToken: prev?.clinicId === clinicIdParam ? prev.nowServingToken : null,
      }));

      try {
        const res = await fetch(
          `/api/clinics/${encodeURIComponent(clinicIdParam)}/queue?day=${encodeURIComponent(todayKey())}`,
          {
            credentials: "same-origin",
            signal: controller.signal,
          },
        );
        if (!res.ok) {
          throw new Error("Queue unavailable");
        }
        const data = (await res.json()) as PublicClinicQueueResponse;
        if (reqId !== queueReqRef.current) return;

        const nowServingToken =
          Array.isArray(data.nowServing) && data.nowServing.length > 0 && data.nowServing[0]?.tokenCode
            ? String(data.nowServing[0].tokenCode)
            : null;

        setQueueFetch({
          clinicId: clinicIdParam,
          loading: false,
          error: false,
          waiting: typeof data.stats?.waiting === "number" ? data.stats.waiting : 0,
          inConsultation:
            typeof data.stats?.inConsultation === "number" ? data.stats.inConsultation : 0,
          nowServingToken,
        });
      } catch {
        if (controller.signal.aborted || reqId !== queueReqRef.current) return;
        setQueueFetch({
          clinicId: clinicIdParam,
          loading: false,
          error: true,
          waiting: 0,
          inConsultation: 0,
          nowServingToken: null,
        });
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mounted, hasMissingClinic, clinicIdParam, queueRefreshNonce]);

  const isOpenNow = useMemo(
    () => computeOperatingStatus(clinic?.openingTime, clinic?.closingTime),
    [clinic?.openingTime, clinic?.closingTime],
  );
  const hasDoctors = doctors.length > 0;
  const isStaff = user?.role === "STAFF";
  const isAcceptingWalkIns = hasDoctors && (isOpenNow === null || isOpenNow);

  const nonAcceptingReason = useMemo(() => {
    if (!hasDoctors) {
      return "Walk-in queue requires an active doctor at this clinic.";
    }
    if (isOpenNow === false && clinic) {
      return `Walk-in check-in is closed outside clinic operating hours (${clinic.openingTime} – ${clinic.closingTime}).`;
    }
    return "";
  }, [hasDoctors, isOpenNow, clinic]);

  const existingActiveEntry: QueueEntry | null = useMemo(() => {
    if (!user || user.role !== "PATIENT" || activeQueue.length === 0) return null;
    return activeQueue.find((entry) => entry.clinic?.id === clinicIdParam) ?? activeQueue[0];
  }, [user, activeQueue, clinicIdParam]);

  const effectiveStep: "select" | "review" | "confirm" = useMemo(() => {
    if (confirmedResult) return "confirm";
    if (stepOverride) return stepOverride;
    if (
      stepParam === "review" &&
      !authLoading &&
      user?.role === "PATIENT" &&
      isAcceptingWalkIns &&
      selectedDoctor &&
      !existingActiveEntry
    ) {
      return "review";
    }
    return "select";
  }, [
    confirmedResult,
    stepOverride,
    stepParam,
    authLoading,
    user,
    isAcceptingWalkIns,
    selectedDoctor,
    existingActiveEntry,
  ]);

  const handleProceedToReview = () => {
    if (!clinic || !selectedDoctor || !isAcceptingWalkIns) return;
    setActionError("");
    setConflictEntryId(null);

    if (!user) {
      const returnTo = buildQueueJoinUrl(clinic.id, selectedDoctor.id, "review");
      router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }

    if (user.role !== "PATIENT") {
      setActionError("Clinic staff accounts cannot join patient walk-in queues.");
      return;
    }

    if (existingActiveEntry) {
      setConflictEntryId(existingActiveEntry.id);
      setActionError(
        `You already hold active token ${existingActiveEntry.tokenCode}. Track or complete it before joining another queue.`,
      );
      return;
    }

    setStepOverride("review");
  };

  const handleConfirmJoin = async () => {
    if (!clinic || !selectedDoctor || submitLockRef.current || submitting) return;
    setActionError("");
    setConflictEntryId(null);

    if (!user) {
      const returnTo = buildQueueJoinUrl(clinic.id, selectedDoctor.id, "review");
      router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      return;
    }

    if (user.role !== "PATIENT") {
      setActionError("Clinic staff accounts cannot join patient walk-in queues.");
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);

    try {
      // Revalidate latest clinic/walk-in eligibility before submission
      const recheckClinicRes = await fetch(`/api/clinics/${encodeURIComponent(clinic.id)}`, {
        credentials: "same-origin",
      });
      if (!recheckClinicRes.ok) {
        throw new Error("This clinic is currently unavailable for walk-in registration.");
      }
      const recheckClinicData = (await recheckClinicRes.json().catch(() => ({}))) as {
        clinic?: Clinic;
      };
      const latestClinic = recheckClinicData.clinic;
      const latestDoc = latestClinic?.doctors?.find(
        (d) => d.id === selectedDoctor.id && d.isActive !== false,
      );
      if (!latestClinic || !latestDoc) {
        setStepOverride("select");
        throw new Error("The selected doctor is no longer available for walk-in check-in.");
      }
      const openCheck = computeOperatingStatus(latestClinic.openingTime, latestClinic.closingTime);
      if (openCheck === false) {
        setClinicFetch({ id: clinic.id, clinic: latestClinic, error: "" });
        setStepOverride("select");
        throw new Error(
          `Walk-in queue is closed outside operating hours (${latestClinic.openingTime} – ${latestClinic.closingTime}).`,
        );
      }

      const response = await fetch("/api/queue", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doctorId: selectedDoctor.id }),
      });

      if (response.status === 401) {
        const returnTo = buildQueueJoinUrl(clinic.id, selectedDoctor.id, "review");
        router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
        return;
      }

      const data = (await response.json().catch(() => ({}))) as Partial<QueueJoinResult> & {
        error?: string;
      };

      if (response.status === 409) {
        await refreshPatient().catch(() => undefined);
        const meRes = await fetch("/api/me/queue", { credentials: "same-origin" }).catch(() => null);
        if (meRes && meRes.ok) {
          const meData = (await meRes.json().catch(() => ({}))) as { active?: QueueEntry[] };
          const activeId = Array.isArray(meData.active) ? meData.active[0]?.id : undefined;
          if (activeId) setConflictEntryId(activeId);
        }
        setQueueRefreshNonce((n) => n + 1);
        throw new Error(
          data.error ?? "You already hold an active queue token. Complete it before joining again.",
        );
      }

      if (!response.ok || response.status !== 201 || !data.entry) {
        setQueueRefreshNonce((n) => n + 1);
        throw new Error(data.error ?? "Could not join the walk-in queue. Please try again.");
      }

      const result: QueueJoinResult = {
        entry: data.entry,
        position: typeof data.position === "number" ? data.position : 1,
        estimatedWaitMinutes:
          typeof data.estimatedWaitMinutes === "number" ? data.estimatedWaitMinutes : 0,
      };

      await refreshPatient().catch(() => undefined);
      setConfirmedResult(result);
      setStepOverride("select");
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Could not join the walk-in queue. Please try again.",
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (!mounted || clinicLoading) {
    return (
      <section className={cx("qj-page")} aria-label="Join walk-in queue">
        <div className={cx("qj-container")}>
          <div className={cx("qj-header")}>
            <div className={cx("qj-skeleton-line")} style={{ width: 200, height: 14, marginBottom: 14 }} />
            <div className={cx("qj-skeleton-line")} style={{ width: 280, height: 34, marginBottom: 10 }} />
            <div className={cx("qj-skeleton-line")} style={{ width: 420, maxWidth: "100%", height: 18 }} />
          </div>
          <div className={cx("qj-stack")}>
            <div className={cx("qj-card")}>
              <div className={cx("qj-skeleton-line")} style={{ width: "45%", height: 22, marginBottom: 14 }} />
              <div className={cx("qj-skeleton-line")} style={{ width: "65%", height: 16 }} />
            </div>
            <div className={cx("qj-card")}>
              <div className={cx("qj-skeleton-line")} style={{ width: "35%", height: 22, marginBottom: 14 }} />
              <div className={cx("qj-stats-grid")}>
                <div className={cx("qj-stat-card")} style={{ height: 84 }} />
                <div className={cx("qj-stat-card")} style={{ height: 84 }} />
                <div className={cx("qj-stat-card")} style={{ height: 84 }} />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (clinicError || !clinic) {
    return (
      <section className={cx("qj-page")} aria-label="Walk-in queue unavailable">
        <div className={cx("qj-container")}>
          <div className={cx("qj-state-card")}>
            <div className={`${cx("qj-state-icon")} ${cx("qj-state-icon-error")}`}>
              <Icon name="clock" size={28} />
            </div>
            <h1 className={cx("qj-state-title")}>Unable to Open Walk-in Queue</h1>
            <p className={cx("qj-state-desc")}>
              {clinicError || "The selected clinic is invalid or currently unavailable."}
            </p>
            <div className={cx("qj-state-actions")}>
              <Link href="/find-care" className={cx("qj-btn-primary")}>
                Find Care
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (effectiveStep === "confirm" && confirmedResult) {
    const patientsAhead =
      typeof confirmedResult.position === "number" && confirmedResult.position > 0
        ? confirmedResult.position - 1
        : null;

    return (
      <section className={cx("qj-page")} aria-label="Token Confirmation">
        <div className={cx("qj-container")}>
          <div className={cx("qj-breadcrumb-row")}>
            <nav className={cx("qj-breadcrumb")} aria-label="Breadcrumb">
              <Link href="/find-care" className={cx("qj-breadcrumb-link")}>
                Find Care
              </Link>
              <span aria-hidden="true">/</span>
              <Link href={`/clinics/${clinic.id}`} className={cx("qj-breadcrumb-link")}>
                {clinic.name}
              </Link>
              <span aria-hidden="true">/</span>
              <span className={cx("qj-breadcrumb-current")}>Queue Token</span>
            </nav>
          </div>

          <header className={cx("qj-header")}>
            <h1 className={cx("qj-title")}>You&apos;ve joined the queue</h1>
            <p className={cx("qj-subtitle")}>
              Track your queue status and stay updated on your turn.
            </p>
          </header>

          <div className={cx("qj-token-card")}>
            <p className={cx("qj-token-label")}>Assigned Token Number</p>
            <p className={cx("qj-token-code")}>{confirmedResult.entry.tokenCode}</p>
            <div className={cx("qj-token-status-wrap")}>
              <span
                className={`${cx("qj-badge")} ${
                  confirmedResult.entry.status === "IN_CONSULTATION"
                    ? cx("qj-badge-open")
                    : cx("qj-badge-waiting")
                }`}
              >
                {confirmedResult.entry.status === "IN_CONSULTATION" ? "Your Turn" : "Waiting"}
              </span>
            </div>

            <dl className={cx("qj-summary-list")} style={{ textAlign: "left" }}>
              <div className={cx("qj-summary-item")}>
                <dt className={cx("qj-summary-label")}>Clinic</dt>
                <dd className={cx("qj-summary-value")}>{clinic.name}</dd>
              </div>
              <div className={cx("qj-summary-item")}>
                <dt className={cx("qj-summary-label")}>Doctor</dt>
                <dd className={cx("qj-summary-value")}>
                  {confirmedResult.entry.doctor?.name ?? selectedDoctor?.name ?? "Assigned Doctor"}
                </dd>
              </div>
              <div className={cx("qj-summary-item")}>
                <dt className={cx("qj-summary-label")}>Joined at</dt>
                <dd className={cx("qj-summary-value")}>
                  {formatTime(confirmedResult.entry.joinedAt)}
                </dd>
              </div>
              {patientsAhead !== null ? (
                <div className={cx("qj-summary-item")}>
                  <dt className={cx("qj-summary-label")}>Patients ahead</dt>
                  <dd className={cx("qj-summary-value")}>{patientsAhead}</dd>
                </div>
              ) : null}
              <div className={cx("qj-summary-item")}>
                <dt className={cx("qj-summary-label")}>Estimated waiting time</dt>
                <dd className={cx("qj-summary-value")}>
                  {formatWait(confirmedResult.estimatedWaitMinutes)}
                </dd>
              </div>
              <div className={cx("qj-summary-item")}>
                <dt className={cx("qj-summary-label")}>Status</dt>
                <dd className={cx("qj-summary-value")}>
                  {confirmedResult.entry.status === "IN_CONSULTATION" ? "In Consultation" : "Waiting"}
                </dd>
              </div>
            </dl>

            <div className={cx("qj-actions")}>
              <Link href="/my-visits?tab=queue" className={cx("qj-btn-secondary")}>
                View My Visits
              </Link>
              <Link href={`/queue/${confirmedResult.entry.id}`} className={cx("qj-btn-primary")}>
                <span>Track My Queue</span>
                <Icon name="arrow" size={18} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={cx("qj-page")} aria-label="Join walk-in queue">
      <div className={cx("qj-container")}>
        <div className={cx("qj-breadcrumb-row")}>
          <nav className={cx("qj-breadcrumb")} aria-label="Breadcrumb">
            <Link href="/find-care" className={cx("qj-breadcrumb-link")}>
              Find Care
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={`/clinics/${clinic.id}`} className={cx("qj-breadcrumb-link")}>
              {clinic.name}
            </Link>
            <span aria-hidden="true">/</span>
            <span className={cx("qj-breadcrumb-current")}>Join Walk-in Queue</span>
          </nav>

          <Link href={`/clinics/${clinic.id}`} className={cx("qj-back-link")}>
            ← Back to Clinic
          </Link>
        </div>

        <header className={cx("qj-header")}>
          <h1 className={cx("qj-title")}>Join walk-in queue</h1>
          <p className={cx("qj-subtitle")}>
            Join the clinic&apos;s queue and track your turn through CareFlow.
          </p>
        </header>

        <div className={cx("qj-stack")}>
          {/* Clinic Info & Live Queue Availability */}
          <div className={cx("qj-card")}>
            <div className={cx("qj-clinic-head")}>
              <div>
                <h2 className={cx("qj-clinic-name")}>{clinic.name}</h2>
                <p className={cx("qj-clinic-address")}>
                  <Icon name="pin" size={16} />
                  <span>
                    {clinic.address}, {clinic.city}
                  </span>
                </p>
              </div>
              {queueState.loading ? (
                <span className={`${cx("qj-badge")} ${cx("qj-badge-closed")}`}>Checking…</span>
              ) : queueState.error ? (
                <span className={`${cx("qj-badge")} ${cx("qj-badge-error")}`}>
                  Queue Status Unavailable
                </span>
              ) : !isAcceptingWalkIns ? (
                <span className={`${cx("qj-badge")} ${cx("qj-badge-closed")}`}>
                  {isOpenNow === false ? "Closed" : "Walk-ins Unavailable"}
                </span>
              ) : (
                <span className={`${cx("qj-badge")} ${cx("qj-badge-open")}`}>
                  Accepting Walk-ins
                </span>
              )}
            </div>

            {queueState.loading ? (
              <div className={cx("qj-stats-grid")} aria-label="Loading queue availability">
                <div className={cx("qj-stat-card")} style={{ height: 84 }} />
                <div className={cx("qj-stat-card")} style={{ height: 84 }} />
                <div className={cx("qj-stat-card")} style={{ height: 84 }} />
              </div>
            ) : queueState.error ? (
              <div className={cx("qj-error-box")} role="alert">
                <p>Live queue metrics could not be retrieved right now.</p>
                <button
                  type="button"
                  className={cx("qj-retry-btn")}
                  onClick={() => setQueueRefreshNonce((n) => n + 1)}
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className={`${cx("qj-stats-grid")} ${cx("qj-stats-grid-2")}`}>
                <div className={cx("qj-stat-card")}>
                  <p className={cx("qj-stat-val")}>{queueState.waiting}</p>
                  <p className={cx("qj-stat-label")}>Patients waiting</p>
                </div>
                <div className={cx("qj-stat-card")}>
                  <p className={cx("qj-stat-val")}>
                    {queueState.nowServingToken ?? "None"}
                  </p>
                  <p className={cx("qj-stat-label")}>Current serving token</p>
                </div>
              </div>
            )}

            {clinic.openingTime && clinic.closingTime ? (
              <p className={cx("qj-section-desc")} style={{ marginTop: 14, marginBottom: 0 }}>
                Clinic hours: {clinic.openingTime} – {clinic.closingTime}
              </p>
            ) : null}
          </div>

          {!isAcceptingWalkIns ? (
            <div className={cx("qj-warning-box")} role="status">
              <p>{nonAcceptingReason}</p>
            </div>
          ) : null}

          {isStaff ? (
            <div className={cx("qj-error-box")} role="alert">
              <p>
                You are signed in with a clinic staff account. Switch to a patient account to join a
                walk-in queue.
              </p>
            </div>
          ) : null}

          {existingActiveEntry ? (
            <div className={cx("qj-warning-box")} role="status">
              <p>
                You already hold active token <strong>{existingActiveEntry.tokenCode}</strong>
                {existingActiveEntry.clinic?.name ? ` at ${existingActiveEntry.clinic.name}` : ""}.
                Track or complete it before joining another queue.
              </p>
              <Link href={`/queue/${existingActiveEntry.id}`} className={cx("qj-btn-primary")}>
                <span>Track Active Queue ({existingActiveEntry.tokenCode})</span>
                <Icon name="arrow" size={18} />
              </Link>
            </div>
          ) : null}

          {actionError ? (
            <div className={cx("qj-error-box")} role="alert">
              <p>{actionError}</p>
              {conflictEntryId ? (
                <Link href={`/queue/${conflictEntryId}`} className={cx("qj-retry-btn")}>
                  Track Active Queue
                </Link>
              ) : null}
            </div>
          ) : null}

          {effectiveStep === "select" ? (
            <div className={cx("qj-card")}>
              <h2 className={cx("qj-section-title")}>
                {doctors.length > 1 ? "Select Preferred Doctor" : "Consulting Doctor"}
              </h2>
              <p className={cx("qj-section-desc")}>
                {doctors.length > 1
                  ? "Choose an available clinic doctor to join their walk-in queue."
                  : "Walk-in consultations will be assigned to the available clinic doctor."}
              </p>

              {doctors.length > 0 ? (
                <div className={cx("qj-doctor-list")} role="radiogroup" aria-label="Clinic doctors">
                  {doctors.map((doc) => {
                    const selected = selectedDoctor?.id === doc.id;
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={doctors.length === 1 || !isAcceptingWalkIns}
                        className={`${cx("qj-doctor-option")} ${
                          selected ? cx("qj-doctor-option-selected") : ""
                        }`}
                        onClick={() => {
                          setActionError("");
                          setSelectedDoctorIdState(doc.id);
                        }}
                      >
                        <div>
                          <p className={cx("qj-doctor-name")}>{doc.name}</p>
                          <p className={cx("qj-doctor-spec")}>
                            {doc.specialty} · ~{doc.avgConsultMinutes} min per visit
                          </p>
                        </div>
                        <span className={cx("qj-radio-dot")} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {!authLoading && !user ? (
                <p className={cx("qj-notice")}>
                  Patient sign-in is required before joining the queue. Your clinic and doctor
                  selection will be preserved.
                </p>
              ) : null}

              <div className={cx("qj-actions")}>
                <Link href={`/clinics/${clinic.id}`} className={cx("qj-btn-secondary")}>
                  Back to Clinic
                </Link>
                <button
                  type="button"
                  className={cx("qj-btn-primary")}
                  disabled={
                    !isAcceptingWalkIns ||
                    !selectedDoctor ||
                    isStaff ||
                    Boolean(existingActiveEntry) ||
                    queueState.error
                  }
                  onClick={handleProceedToReview}
                >
                  <span>{!user ? "Sign In to Join Queue" : "Continue to Review"}</span>
                  <Icon name="arrow" size={18} />
                </button>
              </div>
            </div>
          ) : (
            <div className={cx("qj-card")}>
              <h2 className={cx("qj-section-title")}>Review Queue Request</h2>
              <p className={cx("qj-section-desc")}>
                Confirm your walk-in queue details before requesting a token.
              </p>

              <dl className={cx("qj-summary-list")}>
                <div className={cx("qj-summary-item")}>
                  <dt className={cx("qj-summary-label")}>Patient Name</dt>
                  <dd className={cx("qj-summary-value")}>{user?.name ?? "Patient"}</dd>
                </div>
                <div className={cx("qj-summary-item")}>
                  <dt className={cx("qj-summary-label")}>Clinic</dt>
                  <dd className={cx("qj-summary-value")}>{clinic.name}</dd>
                </div>
                <div className={cx("qj-summary-item")}>
                  <dt className={cx("qj-summary-label")}>Selected Doctor</dt>
                  <dd className={cx("qj-summary-value")}>
                    {selectedDoctor ? `${selectedDoctor.name} (${selectedDoctor.specialty})` : "—"}
                  </dd>
                </div>
                <div className={cx("qj-summary-item")}>
                  <dt className={cx("qj-summary-label")}>Queue Availability</dt>
                  <dd className={cx("qj-summary-value")}>
                    {queueState.error
                      ? "Unavailable"
                      : `Open · ${queueState.waiting} ${queueState.waiting === 1 ? "patient" : "patients"} waiting`}
                  </dd>
                </div>
                <div className={`${cx("qj-summary-item")} ${cx("qj-summary-full")}`}>
                  <dt className={cx("qj-summary-label")}>Clinic Address</dt>
                  <dd className={cx("qj-summary-value")}>
                    {clinic.address}, {clinic.city}
                  </dd>
                </div>
              </dl>

              <p className={cx("qj-notice")}>
                Your queue position and waiting time may change depending on clinic activity.
              </p>

              <div className={cx("qj-actions")}>
                <Link href={`/clinics/${clinic.id}`} className={cx("qj-btn-secondary")}>
                  Cancel
                </Link>
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  {doctors.length > 1 ? (
                    <button
                      type="button"
                      className={cx("qj-btn-secondary")}
                      disabled={submitting}
                      onClick={() => {
                        setActionError("");
                        setStepOverride("select");
                      }}
                    >
                      Change Doctor
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={cx("qj-btn-primary")}
                    disabled={submitting || !isAcceptingWalkIns || !selectedDoctor || isStaff}
                    onClick={() => void handleConfirmJoin()}
                  >
                    <span>{submitting ? "Joining Queue…" : "Join Queue"}</span>
                    <Icon name="check" size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
