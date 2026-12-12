"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  api,
  Doctor,
  formatTime,
  formatWait,
  QueueEntry,
  StaffOverview,
  todayKey,
} from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import {
  formatStaffLocalDate,
  getQueueStatusMeta,
  sdCx,
  StaffConfirmModal,
  StaffWalkInModal,
} from "@/components/staff-shared";
import styles from "@/components/staff-queue.module.css";

function sqCx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type StaffQueueRow = QueueEntry & {
  joinedAt?: string;
};

type QueueActionChoice = {
  entry: StaffQueueRow;
  action: "CANCEL" | "NO_SHOW";
};

const POLL_INTERVAL_MS = 15_000;
const subscribeNoop = () => () => {};

export function StaffQueueView() {
  const router = useRouter();
  const { user, authLoading } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const today = useMemo(() => (mounted ? todayKey() : ""), [mounted]);

  const [selectedDay, setSelectedDay] = useState("");
  const activeDay = selectedDay || today;
  const isToday = Boolean(today && activeDay === today);

  const [doctorFilter, setDoctorFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");

  const [overview, setOverview] = useState<StaffOverview | null>(null);
  const [doctorsList, setDoctorsList] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fatalError, setFatalError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<QueueActionChoice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fstaff%2Fqueue");
      return;
    }
    if (user.role !== "STAFF") {
      router.replace("/");
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF" || !activeDay) return;
    if (inFlightRef.current) return;

    let cancelled = false;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setRefreshing(true);

      try {
        const [ovRes, docRes] = await Promise.all([
          fetch(`/api/staff/overview?day=${encodeURIComponent(activeDay)}`, {
            credentials: "same-origin",
            signal: controller.signal,
          }),
          fetch("/api/staff/doctors", {
            credentials: "same-origin",
            signal: controller.signal,
          }),
        ]);

        if (ovRes.status === 401 || docRes.status === 401) {
          router.replace("/login?returnTo=%2Fstaff%2Fqueue");
          return;
        }
        if (ovRes.status === 403 || docRes.status === 403) {
          router.replace("/");
          return;
        }

        if (!ovRes.ok) {
          const errJson = (await ovRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? "Unable to load clinic queue.");
        }

        const ovData = (await ovRes.json()) as StaffOverview;
        const docData = docRes.ok
          ? ((await docRes.json().catch(() => ({}))) as { doctors?: Doctor[] })
          : { doctors: [] };

        if (cancelled) return;
        setOverview(ovData);
        if (Array.isArray(docData.doctors)) {
          setDoctorsList(docData.doctors);
        }
        hasLoadedRef.current = true;
        setFatalError("");
        setRefreshError("");
        setLastUpdatedAt(new Date().toISOString());
      } catch (err: unknown) {
        if (cancelled || controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : "Failed to load queue data.";
        if (hasLoadedRef.current) {
          setRefreshError(message);
        } else {
          setFatalError(message);
        }
      } finally {
        inFlightRef.current = false;
        if (!cancelled) {
          setLoading(false);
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
  }, [mounted, authLoading, user, activeDay, reloadTick, router]);

  // 15-second automatic polling when viewing today & tab is visible
  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF" || !isToday) return;
    let intervalId: number | undefined;

    const startPolling = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      if (document.visibilityState !== "visible") return;
      intervalId = window.setInterval(() => {
        if (!inFlightRef.current && document.visibilityState === "visible") {
          setReloadTick((n) => n + 1);
        }
      }, POLL_INTERVAL_MS);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!inFlightRef.current) {
          setReloadTick((n) => n + 1);
        }
        startPolling();
      } else if (intervalId !== undefined) {
        window.clearInterval(intervalId);
        intervalId = undefined;
      }
    };

    startPolling();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [mounted, authLoading, user, isToday]);

  const allEntries = useMemo(
    () => ((overview?.queue.entries ?? []) as StaffQueueRow[]),
    [overview],
  );

  const doctorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of doctorsList) {
      map.set(d.id, d.name);
    }
    for (const entry of allEntries) {
      map.set(entry.doctorId, entry.doctorName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [doctorsList, allEntries]);

  const scopedEntries = useMemo(() => {
    if (doctorFilter === "ALL") return allEntries;
    return allEntries.filter((e) => e.doctorId === doctorFilter);
  }, [allEntries, doctorFilter]);

  const displayedEntries = useMemo(() => {
    return scopedEntries.filter((entry) => {
      if (statusFilter === "ACTIVE") {
        return entry.status === "WAITING" || entry.status === "IN_CONSULTATION";
      }
      if (statusFilter === "ALL") return true;
      return entry.status === statusFilter;
    });
  }, [scopedEntries, statusFilter]);

  const scopedNowServing = useMemo(
    () => scopedEntries.filter((e) => e.status === "IN_CONSULTATION"),
    [scopedEntries],
  );
  const scopedWaiting = useMemo(
    () => scopedEntries.filter((e) => e.status === "WAITING"),
    [scopedEntries],
  );
  const scopedCompleted = useMemo(
    () => scopedEntries.filter((e) => e.status === "COMPLETED"),
    [scopedEntries],
  );
  const scopedNoShows = useMemo(
    () => scopedEntries.filter((e) => e.status === "NO_SHOW"),
    [scopedEntries],
  );
  const nextWaiting = scopedWaiting[0] ?? null;

  const runAction = async (
    entry: StaffQueueRow,
    action: "START" | "COMPLETE" | "CANCEL" | "NO_SHOW",
  ) => {
    if (busyId) return;
    setBusyId(entry.id);
    setActionFeedback(null);
    try {
      await api(`/api/queue/${encodeURIComponent(entry.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      const verb =
        action === "START"
          ? "marked in consultation"
          : action === "COMPLETE"
            ? "completed"
            : action === "CANCEL"
              ? "cancelled"
              : "marked as no-show";
      setActionFeedback({
        type: "success",
        text: `Token ${entry.tokenCode} (${entry.patientName}) ${verb}.`,
      });
      setConfirmAction(null);
      setReloadTick((n) => n + 1);
    } catch (err: unknown) {
      setActionFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not update queue token.",
      });
      setConfirmAction(null);
      setReloadTick((n) => n + 1);
    } finally {
      setBusyId(null);
    }
  };

  if (!mounted || authLoading || loading || !user || user.role !== "STAFF") {
    return (
      <section className={sqCx("sq-page")} aria-label="Queue Management">
        <div className={sqCx("sq-container")}>
          <div className={sqCx("sq-header")}>
            <div>
              <div className={sdCx("sd-skeleton")} style={{ width: 220, height: 32, marginBottom: 8 }} />
              <div className={sdCx("sd-skeleton")} style={{ width: 340, maxWidth: "100%", height: 18 }} />
            </div>
          </div>
          <div className={sqCx("sq-overview-grid")}>
            <div className={sqCx("sq-stat-card")} style={{ height: 112 }} />
            <div className={sqCx("sq-stat-card")} style={{ height: 112 }} />
            <div className={sqCx("sq-stat-card")} style={{ height: 112 }} />
            <div className={sqCx("sq-stat-card")} style={{ height: 112 }} />
          </div>
          <div className={sqCx("sq-card")} style={{ height: 320 }} />
        </div>
      </section>
    );
  }

  return (
    <section className={sqCx("sq-page")} aria-label="Queue Management">
      <div className={sqCx("sq-container")}>
        <header className={sqCx("sq-header")}>
          <div>
            {overview?.clinic ? (
              <p className={sdCx("sd-clinic-meta")}>
                <span>{overview.clinic.name}</span>
                <span aria-hidden="true">·</span>
                <span>{formatStaffLocalDate(activeDay)}</span>
              </p>
            ) : null}
            <h1 className={sqCx("sq-title")}>Queue Management</h1>
            <p className={sqCx("sq-subtitle")}>Monitor patient queues and manage ongoing visits.</p>
          </div>

          <div className={sqCx("sq-header-controls")}>
            {lastUpdatedAt ? (
              <span className={sdCx("sd-updated-text")}>
                Updated {formatTime(lastUpdatedAt)}
              </span>
            ) : null}
            <button
              type="button"
              className={sdCx("sd-btn-secondary")}
              disabled={refreshing}
              onClick={() => setReloadTick((n) => n + 1)}
            >
              <Icon name="clock" size={16} />
              <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
            </button>
            <button
              type="button"
              className={sdCx("sd-btn-primary")}
              onClick={() => setWalkInOpen(true)}
            >
              <Icon name="plus" size={16} />
              <span>Register Walk-in</span>
            </button>
          </div>
        </header>

        {refreshError ? (
          <div className={sdCx("sd-banner-warn")} role="alert">
            <p>
              {refreshError}
              {lastUpdatedAt
                ? ` Showing data from ${formatTime(lastUpdatedAt)} — information may be outdated.`
                : ""}
            </p>
            <button
              type="button"
              className={sdCx("sd-btn-small")}
              onClick={() => setReloadTick((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        ) : null}

        {actionFeedback ? (
          <div
            className={
              actionFeedback.type === "success"
                ? sdCx("sd-banner-success")
                : sdCx("sd-banner-error")
            }
            role={actionFeedback.type === "error" ? "alert" : "status"}
          >
            <p>{actionFeedback.text}</p>
            <button
              type="button"
              className={sdCx("sd-btn-small")}
              onClick={() => setActionFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {fatalError && !overview ? (
          <div className={sdCx("sd-banner-error")} role="alert">
            <p>{fatalError}</p>
            <button
              type="button"
              className={sdCx("sd-btn-small")}
              onClick={() => setReloadTick((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* Current Queue Overview */}
            <section
              className={sqCx("sq-overview-grid")}
              aria-label="Current Queue Overview"
            >
              <article className={sqCx("sq-stat-card")}>
                <span className={sqCx("sq-stat-label")}>Current Serving Token</span>
                <p className={`${sqCx("sq-stat-val")} ${sqCx("sq-stat-val-primary")}`}>
                  {scopedNowServing.length > 0
                    ? scopedNowServing.map((e) => e.tokenCode).join(", ")
                    : "None"}
                </p>
                <p className={sqCx("sq-stat-sub")}>
                  {scopedNowServing.length === 0
                    ? "Ready for next patient"
                    : scopedNowServing.length === 1
                      ? scopedNowServing[0].doctorName
                      : `${scopedNowServing.length} doctors currently serving`}
                </p>
              </article>

              <article className={sqCx("sq-stat-card")}>
                <span className={sqCx("sq-stat-label")}>Patients Waiting</span>
                <p className={sqCx("sq-stat-val")}>{scopedWaiting.length}</p>
                <p className={sqCx("sq-stat-sub")}>In backend token order</p>
              </article>

              <article className={sqCx("sq-stat-card")}>
                <span className={sqCx("sq-stat-label")}>In Consultation</span>
                <p className={sqCx("sq-stat-val")}>{scopedNowServing.length}</p>
                <p className={sqCx("sq-stat-sub")}>Currently with doctor</p>
              </article>

              <article className={sqCx("sq-stat-card")}>
                <span className={sqCx("sq-stat-label")}>Completed Visits</span>
                <p className={sqCx("sq-stat-val")}>{scopedCompleted.length}</p>
                <p className={sqCx("sq-stat-sub")}>
                  {scopedNoShows.length} no-show on selected date
                </p>
              </article>
            </section>

            {/* Queue List Card */}
            <section className={sqCx("sq-card")} aria-label="Queue List">
              <div className={sqCx("sq-toolbar")}>
                <div className={sqCx("sq-filter-row")}>
                  <input
                    type="date"
                    aria-label="Queue date"
                    className={sqCx("sq-select")}
                    value={activeDay}
                    onChange={(e) => setSelectedDay(e.target.value || today)}
                  />
                  <select
                    aria-label="Filter by doctor"
                    className={sqCx("sq-select")}
                    value={doctorFilter}
                    onChange={(e) => setDoctorFilter(e.target.value)}
                  >
                    <option value="ALL">All Doctors (Clinic Queue)</option>
                    {doctorOptions.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by queue status"
                    className={sqCx("sq-select")}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="ACTIVE">Active (Waiting &amp; In Consultation)</option>
                    <option value="ALL">All Statuses</option>
                    <option value="WAITING">Waiting</option>
                    <option value="IN_CONSULTATION">In Consultation</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                    <option value="NO_SHOW">No-show</option>
                  </select>
                </div>

                {nextWaiting && isToday ? (
                  <button
                    type="button"
                    className={sdCx("sd-btn-primary")}
                    disabled={Boolean(busyId)}
                    onClick={() => void runAction(nextWaiting, "START")}
                  >
                    <span>
                      {busyId === nextWaiting.id
                        ? "Calling Next Patient…"
                        : doctorFilter === "ALL"
                          ? `Call Next (${nextWaiting.tokenCode} · ${nextWaiting.doctorName})`
                          : `Call Next (${nextWaiting.tokenCode})`}
                    </span>
                    <Icon name="arrow" size={16} />
                  </button>
                ) : null}
              </div>

              {displayedEntries.length === 0 ? (
                <div className={sdCx("sd-empty-box")}>
                  <h3 className={sdCx("sd-empty-title")}>
                    {allEntries.length === 0
                      ? "No queue entries for this date."
                      : "No matching queue entries."}
                  </h3>
                  <p className={sdCx("sd-empty-desc")}>
                    {allEntries.length === 0
                      ? "Register a walk-in patient or check in an appointment to populate the queue."
                      : "Adjust your doctor or status filters to view other queue tokens."}
                  </p>
                </div>
              ) : (
                <div className={sqCx("sq-table-wrap")}>
                  <table className={sqCx("sq-table")}>
                    <thead>
                      <tr>
                        <th scope="col">Token</th>
                        <th scope="col">Patient</th>
                        <th scope="col">Visit Type</th>
                        <th scope="col">Doctor</th>
                        <th scope="col">Joined At</th>
                        <th scope="col">Queue Status</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedEntries.map((entry) => {
                        const statusMeta = getQueueStatusMeta(entry.status);
                        return (
                          <tr key={entry.id}>
                            <td>
                              <span className={sqCx("sq-token-badge")}>{entry.tokenCode}</span>
                            </td>
                            <td>
                              <span className={sdCx("sd-patient-name")}>{entry.patientName}</span>
                              {entry.patientPhone ? (
                                <span className={sdCx("sd-patient-sub")}>{entry.patientPhone}</span>
                              ) : null}
                            </td>
                            <td>
                              <span
                                className={`${sdCx("sd-badge")} ${
                                  entry.type === "WALK_IN"
                                    ? sdCx("sd-badge-booked")
                                    : sdCx("sd-badge-waiting")
                                }`}
                              >
                                {entry.type === "WALK_IN" ? "Walk-in" : "Appointment"}
                              </span>
                            </td>
                            <td>
                              <span>{entry.doctorName}</span>
                              <span className={sdCx("sd-patient-sub")}>{entry.specialty}</span>
                            </td>
                            <td>
                              <span>{entry.joinedAt ? formatTime(entry.joinedAt) : "—"}</span>
                              {entry.status === "WAITING" ? (
                                <span className={sdCx("sd-patient-sub")}>
                                  {formatWait(entry.estimatedWaitMinutes)}
                                </span>
                              ) : null}
                            </td>
                            <td>
                              <span
                                className={`${sdCx("sd-badge")} ${sdCx(statusMeta.badgeClass)}`}
                              >
                                {statusMeta.label}
                              </span>
                            </td>
                            <td>
                              <div className={sqCx("sq-actions-cell")}>
                                {entry.status === "WAITING" ? (
                                  <>
                                    <button
                                      type="button"
                                      className={sdCx("sd-btn-small")}
                                      disabled={Boolean(busyId)}
                                      onClick={() => void runAction(entry, "START")}
                                    >
                                      {busyId === entry.id ? "Updating…" : "Mark In Progress"}
                                    </button>
                                    <button
                                      type="button"
                                      className={sdCx("sd-btn-small")}
                                      disabled={Boolean(busyId)}
                                      onClick={() =>
                                        setConfirmAction({ entry, action: "NO_SHOW" })
                                      }
                                    >
                                      Mark No-show
                                    </button>
                                    <button
                                      type="button"
                                      className={sdCx("sd-btn-danger-small")}
                                      disabled={Boolean(busyId)}
                                      onClick={() =>
                                        setConfirmAction({ entry, action: "CANCEL" })
                                      }
                                    >
                                      Cancel Entry
                                    </button>
                                  </>
                                ) : null}

                                {entry.status === "IN_CONSULTATION" ? (
                                  <>
                                    <button
                                      type="button"
                                      className={sdCx("sd-btn-small")}
                                      disabled={Boolean(busyId)}
                                      onClick={() => void runAction(entry, "COMPLETE")}
                                    >
                                      {busyId === entry.id ? "Completing…" : "Mark Completed"}
                                    </button>
                                    <button
                                      type="button"
                                      className={sdCx("sd-btn-danger-small")}
                                      disabled={Boolean(busyId)}
                                      onClick={() =>
                                        setConfirmAction({ entry, action: "CANCEL" })
                                      }
                                    >
                                      Cancel Entry
                                    </button>
                                  </>
                                ) : null}

                                {!["WAITING", "IN_CONSULTATION"].includes(entry.status) ? (
                                  <span className={sdCx("sd-patient-sub")}>Completed / Closed</span>
                                ) : null}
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

        {walkInOpen ? (
          <StaffWalkInModal
            doctors={doctorsList}
            showQueueLink={false}
            onClose={() => setWalkInOpen(false)}
            onSuccess={(entry) => {
              setActionFeedback({
                type: "success",
                text: `Walk-in registered for ${entry.patientName}. Token ${entry.tokenCode} issued.`,
              });
              setReloadTick((n) => n + 1);
            }}
          />
        ) : null}

        {confirmAction ? (
          <StaffConfirmModal
            title={
              confirmAction.action === "NO_SHOW"
                ? `Mark ${confirmAction.entry.tokenCode} as no-show?`
                : `Cancel queue entry ${confirmAction.entry.tokenCode}?`
            }
            description={
              confirmAction.action === "NO_SHOW"
                ? `This will remove ${confirmAction.entry.patientName} from the active waiting queue and mark them as no-show.`
                : `This will remove ${confirmAction.entry.patientName} from today's active queue.`
            }
            confirmLabel={
              confirmAction.action === "NO_SHOW" ? "Mark No-show" : "Cancel Queue Entry"
            }
            busy={busyId === confirmAction.entry.id}
            onConfirm={() => void runAction(confirmAction.entry, confirmAction.action)}
            onClose={() => setConfirmAction(null)}
          />
        ) : null}
      </div>
    </section>
  );
}
