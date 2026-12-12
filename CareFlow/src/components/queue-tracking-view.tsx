"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatTime, formatWait, QueueEntry } from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/queue-tracking.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type PatientQueueEntry = QueueEntry & {
  joinedAt?: string;
  startedAt?: string | null;
  completedAt?: string | null;
};

type ClinicQueueResponse = {
  entries?: {
    id: string;
    tokenCode: string;
    status: string;
    position: number;
    estimatedWaitMinutes: number;
  }[];
  nowServing?: { tokenCode?: string }[];
  stats?: {
    waiting?: number;
    inConsultation?: number;
    completed?: number;
  };
};

type StatusPresentation = {
  label: string;
  badgeClass: string;
  message: string;
  terminal: boolean;
};

const POLL_INTERVAL_MS = 15_000;
const subscribeNoop = () => () => {};

function getQueueStatusPresentation(status: string, doctorName: string): StatusPresentation {
  switch (status) {
    case "WAITING":
      return {
        label: "Waiting",
        badgeClass: "qt-badge-waiting",
        message: "You're in the queue. Keep checking your status for updates.",
        terminal: false,
      };
    case "IN_CONSULTATION":
      return {
        label: "Your Turn",
        badgeClass: "qt-badge-turn",
        message: `It's your turn — your consultation with ${doctorName} is in progress.`,
        terminal: false,
      };
    case "COMPLETED":
      return {
        label: "Completed",
        badgeClass: "qt-badge-completed",
        message: "Your visit has been completed.",
        terminal: true,
      };
    case "CANCELLED":
      return {
        label: "Cancelled",
        badgeClass: "qt-badge-error",
        message: "You are no longer in this queue.",
        terminal: true,
      };
    case "NO_SHOW":
      return {
        label: "No-show",
        badgeClass: "qt-badge-error",
        message: "You missed your turn. Contact the clinic for assistance if needed.",
        terminal: true,
      };
    default:
      return {
        label: status.toLowerCase().replaceAll("_", " "),
        badgeClass: "qt-badge-info",
        message: "Check with the clinic front desk for the latest update.",
        terminal: true,
      };
  }
}

export function QueueTrackingView({ queueId }: { queueId: string }) {
  const router = useRouter();
  const { user, authLoading } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const [entry, setEntry] = useState<PatientQueueEntry | null>(null);
  const [clinicNowServing, setClinicNowServing] = useState<string | null>(null);
  const [clinicPosition, setClinicPosition] = useState<number | null>(null);
  const [clinicEstimatedWait, setClinicEstimatedWait] = useState<number | null>(null);
  const [clinicMetricsAvailable, setClinicMetricsAvailable] = useState(false);

  const [initialLoading, setInitialLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [fatalError, setFatalError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [pollTick, setPollTick] = useState(0);

  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const hasEntryRef = useRef(false);

  // Route guard for unauthenticated or non-patient visitors
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace(`/login?returnTo=${encodeURIComponent(`/queue/${queueId}`)}`);
      return;
    }
    if (user.role !== "PATIENT") {
      router.replace("/");
    }
  }, [authLoading, user, router, queueId]);

  // Fetch patient's authorized entry + clinic-wide metrics
  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "PATIENT") return;
    if (inFlightRef.current) return;

    let cancelled = false;
    const controller = new AbortController();
    abortRef.current = controller;

    const timer = window.setTimeout(async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setRefreshing(true);

      try {
        const meRes = await fetch("/api/me/queue", {
          credentials: "same-origin",
          signal: controller.signal,
        });

        if (meRes.status === 401) {
          router.replace(`/login?returnTo=${encodeURIComponent(`/queue/${queueId}`)}`);
          return;
        }
        if (!meRes.ok) {
          throw new Error("We could not retrieve your queue status right now.");
        }

        const meData = (await meRes.json()) as { entries?: PatientQueueEntry[] };
        const matched = Array.isArray(meData.entries)
          ? meData.entries.find((item) => item.id === queueId)
          : undefined;

        if (cancelled) return;

        if (!matched) {
          setEntry(null);
          hasEntryRef.current = false;
          setNotFound(true);
          setFatalError("");
          setRefreshError("");
          return;
        }

        let nextServing: string | null = null;
        let nextPos: number | null = null;
        let nextWait: number | null = null;
        let metricsOk = false;

        if (matched.clinic?.id) {
          const clinicRes = await fetch(
            `/api/clinics/${encodeURIComponent(matched.clinic.id)}/queue`,
            {
              credentials: "same-origin",
              signal: controller.signal,
            },
          ).catch(() => null);

          if (clinicRes && clinicRes.ok) {
            const clinicData = (await clinicRes.json().catch(() => ({}))) as ClinicQueueResponse;
            metricsOk = true;
            nextServing =
              Array.isArray(clinicData.nowServing) &&
              clinicData.nowServing.length > 0 &&
              clinicData.nowServing[0]?.tokenCode
                ? String(clinicData.nowServing[0].tokenCode)
                : null;

            const matchingClinicRow = Array.isArray(clinicData.entries)
              ? clinicData.entries.find((row) => row.id === matched.id)
              : undefined;

            if (matchingClinicRow) {
              nextPos = matchingClinicRow.position;
              nextWait = matchingClinicRow.estimatedWaitMinutes;
            }
          }
        }

        if (cancelled) return;

        setEntry(matched);
        hasEntryRef.current = true;
        setNotFound(false);
        setFatalError("");
        setRefreshError("");
        setClinicMetricsAvailable(metricsOk);
        if (metricsOk) {
          setClinicNowServing(nextServing);
          setClinicPosition(nextPos);
          setClinicEstimatedWait(nextWait);
        } else {
          setClinicNowServing(null);
          setClinicPosition(null);
          setClinicEstimatedWait(null);
        }
        setLastUpdatedAt(new Date().toISOString());
      } catch (err: unknown) {
        if (cancelled || controller.signal.aborted) return;
        const msg =
          err instanceof Error ? err.message : "Unable to update queue status right now.";
        if (hasEntryRef.current) {
          setRefreshError(msg);
        } else {
          setFatalError(msg);
        }
      } finally {
        inFlightRef.current = false;
        if (!cancelled) {
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
      inFlightRef.current = false;
    };
  }, [mounted, authLoading, user, queueId, pollTick, router]);

  const statusMeta = useMemo(
    () =>
      entry
        ? getQueueStatusPresentation(entry.status, entry.doctorName)
        : null,
    [entry],
  );

  // Automatic 15-second polling while visible & active
  useEffect(() => {
    if (!mounted || !entry || !statusMeta || statusMeta.terminal) return;

    let intervalId: number | undefined;

    const startPolling = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      if (document.visibilityState !== "visible") return;
      intervalId = window.setInterval(() => {
        if (!inFlightRef.current && document.visibilityState === "visible") {
          setPollTick((n) => n + 1);
        }
      }, POLL_INTERVAL_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (!inFlightRef.current) {
          setPollTick((n) => n + 1);
        }
        startPolling();
      } else if (intervalId !== undefined) {
        window.clearInterval(intervalId);
        intervalId = undefined;
      }
    };

    startPolling();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [mounted, entry, statusMeta]);

  const handleManualRefresh = () => {
    if (inFlightRef.current || refreshing) return;
    setPollTick((n) => n + 1);
  };

  if (!mounted || authLoading || initialLoading || !user || user.role !== "PATIENT") {
    return (
      <section className={cx("qt-page")} aria-label="Track your queue">
        <div className={cx("qt-container")}>
          <div className={cx("qt-header")}>
            <div className={cx("qt-skeleton-line")} style={{ width: 190, height: 14, marginBottom: 14 }} />
            <div className={cx("qt-skeleton-line")} style={{ width: 280, height: 34, marginBottom: 10 }} />
            <div className={cx("qt-skeleton-line")} style={{ width: 380, maxWidth: "100%", height: 18 }} />
          </div>
          <div className={cx("qt-stack")}>
            <div className={cx("qt-token-card")}>
              <div className={cx("qt-skeleton-line")} style={{ width: 160, height: 56, marginInline: "auto", marginBottom: 14 }} />
              <div className={cx("qt-skeleton-line")} style={{ width: 240, height: 20, marginInline: "auto" }} />
            </div>
            <div className={cx("qt-stats-grid")}>
              <div className={cx("qt-stat-card")} style={{ height: 92 }} />
              <div className={cx("qt-stat-card")} style={{ height: 92 }} />
              <div className={cx("qt-stat-card")} style={{ height: 92 }} />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (notFound || fatalError || !entry || !statusMeta) {
    return (
      <section className={cx("qt-page")} aria-label="Queue entry unavailable">
        <div className={cx("qt-container")}>
          <div className={cx("qt-state-card")}>
            <div className={`${cx("qt-state-icon")} ${cx("qt-state-icon-error")}`}>
              <Icon name="clock" size={28} />
            </div>
            <h1 className={cx("qt-state-title")}>
              {notFound ? "Queue Entry Not Found" : "Unable to Load Queue Status"}
            </h1>
            <p className={cx("qt-state-desc")}>
              {notFound
                ? "This queue entry could not be found under your account or is from a previous day."
                : fatalError || "A temporary network issue occurred while loading your queue."}
            </p>
            <div className={cx("qt-state-actions")}>
              {!notFound ? (
                <button
                  type="button"
                  className={cx("qt-btn-primary")}
                  onClick={handleManualRefresh}
                >
                  Retry
                </button>
              ) : null}
              <Link
                href="/my-visits?tab=queue"
                className={notFound ? cx("qt-btn-primary") : cx("qt-btn-secondary")}
              >
                Back to My Visits
              </Link>
              <Link href="/find-care" className={cx("qt-btn-secondary")}>
                Find Care
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const patientsAheadDisplay =
    entry.status === "IN_CONSULTATION"
      ? "0 (Your turn)"
      : clinicMetricsAvailable && clinicPosition !== null && clinicPosition > 0
        ? String(clinicPosition - 1)
        : "Not available";

  const waitDisplay =
    entry.status === "IN_CONSULTATION"
      ? "Now"
      : clinicMetricsAvailable && clinicEstimatedWait !== null
        ? formatWait(clinicEstimatedWait)
        : "Not available";

  const servingDisplay = clinicMetricsAvailable
    ? clinicNowServing ?? "None currently"
    : "Not available";

  return (
    <section className={cx("qt-page")} aria-label="Track your queue">
      <div className={cx("qt-container")}>
        <div className={cx("qt-breadcrumb-row")}>
          <nav className={cx("qt-breadcrumb")} aria-label="Breadcrumb">
            <Link href="/my-visits?tab=queue" className={cx("qt-breadcrumb-link")}>
              My Visits
            </Link>
            <span aria-hidden="true">/</span>
            <span className={cx("qt-breadcrumb-current")}>Track Queue</span>
          </nav>

          <Link href="/my-visits?tab=queue" className={cx("qt-back-link")}>
            ← Back to My Visits
          </Link>
        </div>

        <header className={cx("qt-header")}>
          <h1 className={cx("qt-title")}>Track your queue</h1>
          <p className={cx("qt-subtitle")}>
            Stay updated on your current queue position and consultation status.
          </p>
        </header>

        <div className={cx("qt-stack")}>
          {refreshError ? (
            <div className={cx("qt-warning-banner")} role="alert">
              <p>
                {refreshError}
                {lastUpdatedAt
                  ? ` Showing last update from ${formatTime(lastUpdatedAt)} — information may be outdated.`
                  : ""}
              </p>
              <button
                type="button"
                className={cx("qt-retry-btn")}
                disabled={refreshing}
                onClick={handleManualRefresh}
              >
                Retry
              </button>
            </div>
          ) : null}

          {/* A. Your Token */}
          <section className={cx("qt-token-card")} aria-label="Your Token">
            <p className={cx("qt-token-caption")}>Your Token</p>
            <p className={cx("qt-token-code")}>{entry.tokenCode}</p>

            <div className={cx("qt-status-wrap")} aria-live="polite" aria-atomic="true">
              <span className={`${cx("qt-badge")} ${cx(statusMeta.badgeClass)}`}>
                {statusMeta.label}
              </span>
              <p className={cx("qt-status-msg")}>{statusMeta.message}</p>
            </div>

            <div className={cx("qt-token-meta")}>
              <h2 className={cx("qt-clinic-name")}>{entry.clinic?.name ?? "CareFlow Clinic"}</h2>
              <p className={cx("qt-doctor-line")}>
                {entry.doctorName} · {entry.specialty}
              </p>
            </div>
          </section>

          {/* B. Queue Overview */}
          <section aria-labelledby="queue-overview-heading">
            <div className={cx("qt-section-head")}>
              <h2 id="queue-overview-heading" className={cx("qt-section-title")}>
                Queue Overview
              </h2>
              {lastUpdatedAt ? (
                <p className={cx("qt-updated-text")}>
                  Last updated at {formatTime(lastUpdatedAt)}
                </p>
              ) : null}
            </div>

            {!statusMeta.terminal ? (
              <div className={cx("qt-stats-grid")}>
                <div className={cx("qt-stat-card")}>
                  <p className={cx("qt-stat-val")}>{servingDisplay}</p>
                  <p className={cx("qt-stat-label")}>Current serving token</p>
                </div>
                <div className={cx("qt-stat-card")}>
                  <p className={cx("qt-stat-val")}>{patientsAheadDisplay}</p>
                  <p className={cx("qt-stat-label")}>Patients ahead of you</p>
                </div>
                <div className={cx("qt-stat-card")}>
                  <p className={cx("qt-stat-val")}>{waitDisplay}</p>
                  <p className={cx("qt-stat-label")}>Estimated waiting time</p>
                </div>
              </div>
            ) : (
              <div className={`${cx("qt-stats-grid")} ${cx("qt-stats-grid-2")}`}>
                <div className={cx("qt-stat-card")}>
                  <p className={cx("qt-stat-val")}>{statusMeta.label}</p>
                  <p className={cx("qt-stat-label")}>Final queue status</p>
                </div>
                <div className={cx("qt-stat-card")}>
                  <p className={cx("qt-stat-val")}>
                    {entry.completedAt ? formatTime(entry.completedAt) : "Not available"}
                  </p>
                  <p className={cx("qt-stat-label")}>Updated at</p>
                </div>
              </div>
            )}
          </section>

          {/* C. Visit Information */}
          <section className={cx("qt-info-card")} aria-labelledby="visit-info-heading">
            <h2 id="visit-info-heading" className={cx("qt-section-title")}>
              Visit Information
            </h2>

            <dl className={cx("qt-info-grid")}>
              <div className={cx("qt-info-item")}>
                <dt className={cx("qt-info-label")}>Doctor</dt>
                <dd className={cx("qt-info-value")}>
                  {entry.doctorName} · {entry.specialty}
                </dd>
              </div>
              <div className={cx("qt-info-item")}>
                <dt className={cx("qt-info-label")}>Queue Joined</dt>
                <dd className={cx("qt-info-value")}>
                  {entry.joinedAt ? formatTime(entry.joinedAt) : "Not available"}
                </dd>
              </div>
              <div className={cx("qt-info-item")}>
                <dt className={cx("qt-info-label")}>Visit Type</dt>
                <dd className={cx("qt-info-value")}>
                  {entry.type === "WALK_IN" ? "Walk-in Queue" : "Appointment Check-in"}
                </dd>
              </div>
              <div className={cx("qt-info-item")}>
                <dt className={cx("qt-info-label")}>Queue Reference</dt>
                <dd className={cx("qt-info-value")}>{entry.id}</dd>
              </div>
              {entry.clinic ? (
                <div className={`${cx("qt-info-item")} ${cx("qt-info-full")}`}>
                  <dt className={cx("qt-info-label")}>Clinic Address</dt>
                  <dd className={cx("qt-info-value")}>
                    {entry.clinic.address}, {entry.clinic.city}
                    {entry.clinic.phone ? ` · ${entry.clinic.phone}` : ""}
                  </dd>
                </div>
              ) : null}
            </dl>

            {!statusMeta.terminal ? (
              <p className={cx("qt-helper-note")}>
                Need to leave this queue? Please inform the clinic front desk in person
                {entry.clinic?.phone ? ` or call ${entry.clinic.phone}` : ""}.
              </p>
            ) : null}
          </section>

          {/* D. Queue Actions */}
          <div className={cx("qt-actions")}>
            <Link href="/my-visits?tab=queue" className={cx("qt-btn-secondary")}>
              Back to My Visits
            </Link>
            <div className={cx("qt-actions-group")}>
              <button
                type="button"
                className={cx("qt-btn-primary")}
                disabled={refreshing}
                onClick={handleManualRefresh}
              >
                <Icon name="clock" size={18} />
                <span>{refreshing ? "Refreshing…" : "Refresh Status"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
