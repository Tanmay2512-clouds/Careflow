"use client";

import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Appointment,
  formatDateTime,
  formatDay,
  formatTime,
  formatWait,
  QueueEntry,
  todayKey,
} from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon, Modal } from "@/components/careflow-ui";
import styles from "@/components/my-visits.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type VisitsTab = "upcoming" | "past" | "queue";

const TAB_CONFIG: { id: VisitsTab; label: string }[] = [
  { id: "upcoming", label: "Upcoming Appointments" },
  { id: "past", label: "Past Appointments" },
  { id: "queue", label: "Active Queue" },
];

type BadgeVariant = "confirmed" | "completed" | "waiting" | "cancelled" | "info" | "muted";

function getAppointmentBadge(status: string): { label: string; variant: BadgeVariant } {
  switch (status) {
    case "BOOKED":
      return { label: "Confirmed", variant: "confirmed" };
    case "CHECKED_IN":
      return { label: "Checked In", variant: "info" };
    case "COMPLETED":
      return { label: "Completed", variant: "completed" };
    case "CANCELLED":
      return { label: "Cancelled", variant: "cancelled" };
    case "NO_SHOW":
      return { label: "No Show", variant: "muted" };
    default:
      return { label: status.toLowerCase().replaceAll("_", " "), variant: "muted" };
  }
}

function getQueueBadge(status: string): { label: string; variant: BadgeVariant } {
  switch (status) {
    case "WAITING":
      return { label: "Waiting", variant: "waiting" };
    case "IN_CONSULTATION":
      return { label: "Your Turn", variant: "confirmed" };
    default:
      return { label: status.toLowerCase().replaceAll("_", " "), variant: "muted" };
  }
}

function formatReference(id: string): string {
  return id.length > 8 ? `CF-${id.slice(-8).toUpperCase()}` : `CF-${id.toUpperCase()}`;
}

export function MyVisitsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, refreshPatient, setNotice } = useCareFlow();

  const initialTabParam = searchParams.get("tab");
  const initialTab: VisitsTab =
    initialTabParam === "queue" || initialTabParam === "past" ? initialTabParam : "upcoming";

  const [activeTab, setActiveTab] = useState<VisitsTab>(initialTab);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [appointmentsLoading, setAppointmentsLoading] = useState(true);
  const [appointmentsError, setAppointmentsError] = useState(false);
  const [appointmentsTick, setAppointmentsTick] = useState(0);

  const [queueEntries, setQueueEntries] = useState<QueueEntry[]>([]);
  const [queueClinicMetrics, setQueueClinicMetrics] = useState<
    Record<string, { position: number; estimatedWaitMinutes: number }>
  >({});
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState(false);
  const [queueTick, setQueueTick] = useState(0);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionFeedbackError, setActionFeedbackError] = useState("");

  const apptReqRef = useRef(0);
  const queueReqRef = useRef(0);

  // Route protection for unauthenticated / non-patient visitors
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fmy-visits");
      return;
    }
    if (user.role !== "PATIENT") {
      router.replace("/");
    }
  }, [authLoading, user, router]);

  // Independent Appointments fetch
  useEffect(() => {
    if (authLoading || !user || user.role !== "PATIENT") return;
    let unmounted = false;
    const reqId = ++apptReqRef.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);

    fetch("/api/appointments", {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login?returnTo=%2Fmy-visits");
          return null;
        }
        if (!response.ok) {
          throw new Error("Unable to load appointments");
        }
        const data = (await response.json()) as { appointments?: unknown };
        if (!data || !Array.isArray(data.appointments)) {
          throw new Error("Invalid appointments response");
        }
        return data.appointments as Appointment[];
      })
      .then((list) => {
        if (unmounted || reqId !== apptReqRef.current || list === null) return;
        setAppointments(list);
        setAppointmentsError(false);
      })
      .catch(() => {
        if (unmounted || reqId !== apptReqRef.current) return;
        setAppointmentsError(true);
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!unmounted && reqId === apptReqRef.current) {
          setAppointmentsLoading(false);
        }
      });

    return () => {
      unmounted = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [authLoading, user, appointmentsTick, router]);

  // Independent Active Queue fetch
  useEffect(() => {
    if (authLoading || !user || user.role !== "PATIENT") return;
    let unmounted = false;
    const reqId = ++queueReqRef.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);

    fetch("/api/me/queue", {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login?returnTo=%2Fmy-visits");
          return null;
        }
        if (!response.ok) {
          throw new Error("Unable to load queue");
        }
        const data = (await response.json()) as { entries?: unknown };
        if (!data || !Array.isArray(data.entries)) {
          throw new Error("Invalid queue response");
        }
        return data.entries as QueueEntry[];
      })
      .then(async (entries) => {
        if (unmounted || reqId !== queueReqRef.current || entries === null) return;
        setQueueEntries(entries);
        setQueueError(false);

        const activeClinicIds = Array.from(
          new Set(
            entries
              .filter((e) => e.status === "WAITING" || e.status === "IN_CONSULTATION")
              .map((e) => e.clinic?.id)
              .filter((cid): cid is string => Boolean(cid)),
          ),
        );

        if (activeClinicIds.length > 0) {
          const metrics: Record<string, { position: number; estimatedWaitMinutes: number }> = {};
          await Promise.all(
            activeClinicIds.map(async (cid) => {
              const clinicRes = await fetch(`/api/clinics/${encodeURIComponent(cid)}/queue`, {
                credentials: "same-origin",
                signal: controller.signal,
              }).catch(() => null);
              if (!clinicRes || !clinicRes.ok) return;
              const clinicData = (await clinicRes.json().catch(() => ({}))) as {
                entries?: { id: string; position: number; estimatedWaitMinutes: number }[];
              };
              if (!Array.isArray(clinicData.entries)) return;
              for (const row of clinicData.entries) {
                metrics[row.id] = {
                  position: row.position,
                  estimatedWaitMinutes: row.estimatedWaitMinutes,
                };
              }
            }),
          );
          if (!unmounted && reqId === queueReqRef.current) {
            setQueueClinicMetrics(metrics);
          }
        }
      })
      .catch(() => {
        if (unmounted || reqId !== queueReqRef.current) return;
        setQueueError(true);
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!unmounted && reqId === queueReqRef.current) {
          setQueueLoading(false);
        }
      });

    return () => {
      unmounted = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [authLoading, user, queueTick, router]);

  const retryAppointments = () => {
    setAppointmentsLoading(true);
    setAppointmentsError(false);
    setAppointmentsTick((n) => n + 1);
  };

  const retryQueue = () => {
    setQueueLoading(true);
    setQueueError(false);
    setQueueTick((n) => n + 1);
  };

  const upcomingAppointments = useMemo(
    () =>
      appointments.filter((appointment) =>
        ["BOOKED", "CHECKED_IN"].includes(appointment.status),
      ),
    [appointments],
  );

  const pastAppointments = useMemo(
    () =>
      appointments
        .filter((appointment) => !["BOOKED", "CHECKED_IN"].includes(appointment.status))
        .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime()),
    [appointments],
  );

  const activeQueueEntries = useMemo(
    () =>
      queueEntries.filter(
        (entry) => entry.status === "WAITING" || entry.status === "IN_CONSULTATION",
      ),
    [queueEntries],
  );

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex = index;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % TAB_CONFIG.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + TAB_CONFIG.length) % TAB_CONFIG.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = TAB_CONFIG.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    setActiveTab(TAB_CONFIG[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || actionBusyId) return;
    const targetId = cancelTarget.id;
    setActionFeedbackError("");
    setActionBusyId(targetId);

    try {
      const response = await fetch(`/api/appointments/${encodeURIComponent(targetId)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      if (response.status === 401) {
        router.replace("/login?returnTo=%2Fmy-visits");
        return;
      }
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Could not cancel this appointment right now.");
      }

      setCancelTarget(null);
      setNotice("Appointment cancelled.");
      retryAppointments();
      retryQueue();
      void refreshPatient().catch(() => undefined);
    } catch (err) {
      setActionFeedbackError(
        err instanceof Error ? err.message : "Could not cancel this appointment right now.",
      );
      setCancelTarget(null);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCheckIn = async (appointmentId: string) => {
    if (actionBusyId) return;
    setActionFeedbackError("");
    setActionBusyId(appointmentId);

    try {
      const response = await fetch(
        `/api/appointments/${encodeURIComponent(appointmentId)}/checkin`,
        {
          method: "POST",
          credentials: "same-origin",
        },
      );
      if (response.status === 401) {
        router.replace("/login?returnTo=%2Fmy-visits");
        return;
      }
      const data = (await response.json().catch(() => ({}))) as {
        entry?: { tokenCode?: string };
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error ?? "Could not check in right now.");
      }

      setNotice(
        data.entry?.tokenCode
          ? `Checked in. Your token is ${data.entry.tokenCode}.`
          : "Checked in successfully.",
      );
      retryAppointments();
      retryQueue();
      void refreshPatient().catch(() => undefined);
    } catch (err) {
      setActionFeedbackError(
        err instanceof Error ? err.message : "Could not check in right now.",
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const renderSkeletons = (label: string) => (
    <div className={cx("mv-card-list")} aria-busy="true" aria-label={label}>
      {[0, 1].map((item) => (
        <div className={cx("mv-skeleton-card")} key={item}>
          <div className={`${cx("mv-skeleton-line")} ${cx("mv-skeleton-title")}`} />
          <div className={`${cx("mv-skeleton-line")} ${cx("mv-skeleton-med")}`} />
          <div className={`${cx("mv-skeleton-line")} ${cx("mv-skeleton-long")}`} />
        </div>
      ))}
    </div>
  );

  if (authLoading) {
    return (
      <div className={cx("mv-page")}>
        <div className={cx("mv-container")}>
          <header className={cx("mv-header")}>
            <div className={cx("mv-header-text")}>
              <h1 className={cx("mv-title")}>My Visits</h1>
              <p className={cx("mv-subtitle")}>
                Manage your appointments, view your visit history, and track your active queues.
              </p>
            </div>
            <Link href="/find-care" className={cx("mv-find-care-btn")}>
              <Icon name="search" size={18} />
              <span>Find Care</span>
            </Link>
          </header>
          {renderSkeletons("Loading My Visits")}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={cx("mv-page")}>
        <div className={cx("mv-container")}>
          <div className={cx("mv-state-card")}>
            <div className={cx("mv-state-icon")} aria-hidden="true">
              <Icon name="user" size={28} />
            </div>
            <h1 className={cx("mv-state-title")}>Sign in to view your visits</h1>
            <p className={cx("mv-state-desc")}>
              Please sign in with your CareFlow patient account to view appointments and queue
              status.
            </p>
            <Link
              href="/login?returnTo=%2Fmy-visits"
              className={`button button-primary ${cx("mv-state-action")}`}
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (user.role !== "PATIENT") {
    return null;
  }

  const today = todayKey();

  const getTabCount = (tabId: VisitsTab): number | null => {
    if (tabId === "upcoming") {
      return !appointmentsLoading && !appointmentsError ? upcomingAppointments.length : null;
    }
    if (tabId === "past") {
      return !appointmentsLoading && !appointmentsError ? pastAppointments.length : null;
    }
    return !queueLoading && !queueError ? activeQueueEntries.length : null;
  };

  return (
    <div className={cx("mv-page")}>
      <div className={cx("mv-container")}>
        <header className={cx("mv-header")}>
          <div className={cx("mv-header-text")}>
            <h1 className={cx("mv-title")}>My Visits</h1>
            <p className={cx("mv-subtitle")}>
              Manage your appointments, view your visit history, and track your active queues.
            </p>
          </div>
          <Link href="/find-care" className={cx("mv-find-care-btn")}>
            <Icon name="search" size={18} />
            <span>Find Care</span>
          </Link>
        </header>

        <div className={cx("mv-tabs-surface")}>
          <div className={cx("mv-tablist")} role="tablist" aria-label="My Visits sections">
            {TAB_CONFIG.map((tabItem, index) => {
              const selected = activeTab === tabItem.id;
              const count = getTabCount(tabItem.id);
              return (
                <button
                  key={tabItem.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${tabItem.id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${tabItem.id}`}
                  tabIndex={selected ? 0 : -1}
                  className={`${cx("mv-tab")} ${selected ? cx("mv-tab-active") : ""}`}
                  onClick={() => {
                    setActionFeedbackError("");
                    setActiveTab(tabItem.id);
                  }}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                >
                  <span>{tabItem.label}</span>
                  {count !== null && <span className={cx("mv-tab-count")}>{count}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {actionFeedbackError && (
          <div className={cx("mv-modal-summary")} role="alert">
            {actionFeedbackError}
          </div>
        )}

        {/* Tab Panel 1: Upcoming Appointments */}
        {activeTab === "upcoming" && (
          <section
            id="panel-upcoming"
            role="tabpanel"
            aria-labelledby="tab-upcoming"
          >
            <div className={cx("mv-section-bar")}>
              <h2 className={cx("mv-section-heading")}>Upcoming Appointments</h2>
            </div>

            {appointmentsLoading ? (
              renderSkeletons("Loading upcoming appointments")
            ) : appointmentsError ? (
              <div className={cx("mv-state-card")} role="alert">
                <div className={`${cx("mv-state-icon")} ${cx("mv-state-icon-error")}`}>
                  <Icon name="clock" size={28} />
                </div>
                <h3 className={cx("mv-state-title")}>Unable to load upcoming appointments</h3>
                <p className={cx("mv-state-desc")}>
                  We could not retrieve your appointments right now. Please try again.
                </p>
                <button
                  type="button"
                  className={`button button-outline ${cx("mv-state-action")}`}
                  onClick={retryAppointments}
                >
                  Retry
                </button>
              </div>
            ) : upcomingAppointments.length === 0 ? (
              <div className={cx("mv-state-card")}>
                <div className={cx("mv-state-icon")} aria-hidden="true">
                  <Icon name="calendar" size={28} />
                </div>
                <h3 className={cx("mv-state-title")}>No upcoming appointments</h3>
                <p className={cx("mv-state-desc")}>
                  You don&apos;t have any upcoming appointments. Find a clinic and book your next
                  visit.
                </p>
                <Link
                  href="/find-care"
                  className={`button button-primary ${cx("mv-state-action")}`}
                >
                  Find Care
                </Link>
              </div>
            ) : (
              <div className={cx("mv-card-list")}>
                {upcomingAppointments.map((appointment) => {
                  const badge = getAppointmentBadge(appointment.status);
                  const isExpanded = expandedId === appointment.id;
                  const canCheckIn =
                    appointment.status === "BOOKED" && appointment.day === today;
                  const canCancel = ["BOOKED", "CHECKED_IN"].includes(appointment.status);
                  const linkedToken = appointment.queueEntries?.[0];
                  const isBusy = actionBusyId === appointment.id;

                  return (
                    <article
                      key={appointment.id}
                      className={cx("mv-card")}
                      aria-label={`${appointment.clinic.name} appointment`}
                    >
                      <div className={cx("mv-card-top")}>
                        <div className={cx("mv-card-title-group")}>
                          <div className={cx("mv-clinic-row")}>
                            <h3 className={cx("mv-clinic-name")}>{appointment.clinic.name}</h3>
                            <span className={`${cx("mv-badge")} ${cx(`mv-badge-${badge.variant}`)}`}>
                              <span className={cx("mv-badge-dot")} aria-hidden="true" />
                              <span>{badge.label}</span>
                            </span>
                          </div>
                          <p className={cx("mv-doctor-name")}>
                            {appointment.doctor.name}{" "}
                            <span className={cx("mv-doctor-spec")}>
                              · {appointment.doctor.specialty}
                            </span>
                          </p>
                          <div className={cx("mv-meta-grid")}>
                            <span className={cx("mv-meta-item")}>
                              <Icon name="calendar" size={16} />
                              <span>{formatDay(appointment.day)}</span>
                            </span>
                            <span className={cx("mv-meta-item")}>
                              <Icon name="clock" size={16} />
                              <span>{formatTime(appointment.dateTime)}</span>
                            </span>
                            <span className={cx("mv-meta-item")}>
                              <Icon name="pin" size={16} />
                              <span>
                                {appointment.clinic.address}, {appointment.clinic.city}
                              </span>
                            </span>
                          </div>
                        </div>
                        <span className={cx("mv-ref-text")}>
                          Ref: {formatReference(appointment.id)}
                        </span>
                      </div>

                      {isExpanded && (
                        <div className={cx("mv-details-drawer")}>
                          <div className={cx("mv-detail-item")}>
                            <span className={cx("mv-detail-label")}>Appointment Reference</span>
                            <span className={cx("mv-detail-value")}>{appointment.id}</span>
                          </div>
                          <div className={cx("mv-detail-item")}>
                            <span className={cx("mv-detail-label")}>Scheduled Date & Time</span>
                            <span className={cx("mv-detail-value")}>
                              {formatDateTime(appointment.dateTime)}
                            </span>
                          </div>
                          {linkedToken && (
                            <div className={cx("mv-detail-item")}>
                              <span className={cx("mv-detail-label")}>Queue Token</span>
                              <span className={cx("mv-detail-value")}>{linkedToken.tokenCode}</span>
                            </div>
                          )}
                          {appointment.reason && (
                            <div className={cx("mv-detail-item")}>
                              <span className={cx("mv-detail-label")}>Reason for Visit</span>
                              <span className={cx("mv-detail-value")}>{appointment.reason}</span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className={cx("mv-actions")}>
                        <button
                          type="button"
                          className={`${cx("mv-btn")} ${cx("mv-btn-outline")}`}
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedId((curr) =>
                              curr === appointment.id ? null : appointment.id,
                            )
                          }
                        >
                          {isExpanded ? "Hide Details" : "View Details"}
                        </button>
                        <Link
                          href={`/clinics/${appointment.clinic.id}`}
                          className={`${cx("mv-btn")} ${cx("mv-btn-outline")}`}
                        >
                          View Clinic
                        </Link>
                        {canCheckIn && (
                          <button
                            type="button"
                            disabled={isBusy}
                            className={`${cx("mv-btn")} ${cx("mv-btn-primary")}`}
                            onClick={() => void handleCheckIn(appointment.id)}
                          >
                            {isBusy ? "Checking In…" : "Check In"}
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            disabled={isBusy}
                            className={`${cx("mv-btn")} ${cx("mv-btn-danger")}`}
                            onClick={() => setCancelTarget(appointment)}
                          >
                            Cancel Appointment
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Tab Panel 2: Past Appointments */}
        {activeTab === "past" && (
          <section id="panel-past" role="tabpanel" aria-labelledby="tab-past">
            <div className={cx("mv-section-bar")}>
              <h2 className={cx("mv-section-heading")}>Past Appointments</h2>
            </div>

            {appointmentsLoading ? (
              renderSkeletons("Loading past appointments")
            ) : appointmentsError ? (
              <div className={cx("mv-state-card")} role="alert">
                <div className={`${cx("mv-state-icon")} ${cx("mv-state-icon-error")}`}>
                  <Icon name="clock" size={28} />
                </div>
                <h3 className={cx("mv-state-title")}>Unable to load past appointments</h3>
                <p className={cx("mv-state-desc")}>
                  We could not retrieve your visit history right now. Please try again.
                </p>
                <button
                  type="button"
                  className={`button button-outline ${cx("mv-state-action")}`}
                  onClick={retryAppointments}
                >
                  Retry
                </button>
              </div>
            ) : pastAppointments.length === 0 ? (
              <div className={cx("mv-state-card")}>
                <div className={cx("mv-state-icon")} aria-hidden="true">
                  <Icon name="check" size={28} />
                </div>
                <h3 className={cx("mv-state-title")}>No past appointments</h3>
                <p className={cx("mv-state-desc")}>
                  Your previous appointments will appear here once you have a visit history.
                </p>
              </div>
            ) : (
              <div className={cx("mv-card-list")}>
                {pastAppointments.map((appointment) => {
                  const badge = getAppointmentBadge(appointment.status);
                  const isExpanded = expandedId === appointment.id;

                  return (
                    <article
                      key={appointment.id}
                      className={cx("mv-card")}
                      aria-label={`${appointment.clinic.name} past appointment`}
                    >
                      <div className={cx("mv-card-top")}>
                        <div className={cx("mv-card-title-group")}>
                          <div className={cx("mv-clinic-row")}>
                            <h3 className={cx("mv-clinic-name")}>{appointment.clinic.name}</h3>
                            <span className={`${cx("mv-badge")} ${cx(`mv-badge-${badge.variant}`)}`}>
                              <span className={cx("mv-badge-dot")} aria-hidden="true" />
                              <span>{badge.label}</span>
                            </span>
                          </div>
                          <p className={cx("mv-doctor-name")}>
                            {appointment.doctor.name}{" "}
                            <span className={cx("mv-doctor-spec")}>
                              · {appointment.doctor.specialty}
                            </span>
                          </p>
                          <div className={cx("mv-meta-grid")}>
                            <span className={cx("mv-meta-item")}>
                              <Icon name="calendar" size={16} />
                              <span>{formatDateTime(appointment.dateTime)}</span>
                            </span>
                            <span className={cx("mv-meta-item")}>
                              <Icon name="pin" size={16} />
                              <span>
                                {appointment.clinic.address}, {appointment.clinic.city}
                              </span>
                            </span>
                          </div>
                        </div>
                        <span className={cx("mv-ref-text")}>
                          Ref: {formatReference(appointment.id)}
                        </span>
                      </div>

                      {isExpanded && (
                        <div className={cx("mv-details-drawer")}>
                          <div className={cx("mv-detail-item")}>
                            <span className={cx("mv-detail-label")}>Appointment Reference</span>
                            <span className={cx("mv-detail-value")}>{appointment.id}</span>
                          </div>
                          <div className={cx("mv-detail-item")}>
                            <span className={cx("mv-detail-label")}>Final Status</span>
                            <span className={cx("mv-detail-value")}>{badge.label}</span>
                          </div>
                          {appointment.reason && (
                            <div className={cx("mv-detail-item")}>
                              <span className={cx("mv-detail-label")}>Reason for Visit</span>
                              <span className={cx("mv-detail-value")}>{appointment.reason}</span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className={cx("mv-actions")}>
                        <button
                          type="button"
                          className={`${cx("mv-btn")} ${cx("mv-btn-outline")}`}
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedId((curr) =>
                              curr === appointment.id ? null : appointment.id,
                            )
                          }
                        >
                          {isExpanded ? "Hide Details" : "View Details"}
                        </button>
                        <Link
                          href={`/clinics/${appointment.clinic.id}`}
                          className={`${cx("mv-btn")} ${cx("mv-btn-primary")}`}
                        >
                          Book Again
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Tab Panel 3: Active Queue */}
        {activeTab === "queue" && (
          <section id="panel-queue" role="tabpanel" aria-labelledby="tab-queue">
            <div className={cx("mv-section-bar")}>
              <h2 className={cx("mv-section-heading")}>Active Queue</h2>
            </div>

            {queueLoading ? (
              renderSkeletons("Loading active queue")
            ) : queueError ? (
              <div className={cx("mv-state-card")} role="alert">
                <div className={`${cx("mv-state-icon")} ${cx("mv-state-icon-error")}`}>
                  <Icon name="clock" size={28} />
                </div>
                <h3 className={cx("mv-state-title")}>Unable to load active queue</h3>
                <p className={cx("mv-state-desc")}>
                  We could not retrieve your queue status right now. Please try again.
                </p>
                <button
                  type="button"
                  className={`button button-outline ${cx("mv-state-action")}`}
                  onClick={retryQueue}
                >
                  Retry
                </button>
              </div>
            ) : activeQueueEntries.length === 0 ? (
              <div className={cx("mv-state-card")}>
                <div className={cx("mv-state-icon")} aria-hidden="true">
                  <Icon name="clock" size={28} />
                </div>
                <h3 className={cx("mv-state-title")}>No active queues</h3>
                <p className={cx("mv-state-desc")}>
                  You haven&apos;t joined an active clinic queue. Find a clinic to explore available
                  walk-in services.
                </p>
                <Link
                  href="/find-care"
                  className={`button button-primary ${cx("mv-state-action")}`}
                >
                  Find Care
                </Link>
              </div>
            ) : (
              <div className={cx("mv-card-list")}>
                {activeQueueEntries.map((entry) => {
                  const badge = getQueueBadge(entry.status);
                  const joinedAt = (entry as QueueEntry & { joinedAt?: string }).joinedAt;
                  const liveMetrics = queueClinicMetrics[entry.id];
                  const patientsAhead =
                    entry.status === "WAITING" && liveMetrics && liveMetrics.position > 0
                      ? liveMetrics.position - 1
                      : null;
                  const waitMinutes =
                    liveMetrics && typeof liveMetrics.estimatedWaitMinutes === "number"
                      ? liveMetrics.estimatedWaitMinutes
                      : null;

                  return (
                    <article
                      key={entry.id}
                      className={cx("mv-card")}
                      aria-label={`Queue token ${entry.tokenCode}`}
                    >
                      <div className={cx("mv-queue-main")}>
                        <div className={cx("mv-token-box")}>
                          <span className={cx("mv-token-caption")}>Token</span>
                          <span className={cx("mv-token-number")}>{entry.tokenCode}</span>
                          <span className={cx("mv-token-type")}>
                            {entry.type === "WALK_IN" ? "Walk-in" : "Appointment"}
                          </span>
                        </div>

                        <div className={cx("mv-card-title-group")}>
                          <div className={cx("mv-clinic-row")}>
                            <h3 className={cx("mv-clinic-name")}>
                              {entry.clinic?.name ?? "CareFlow Clinic"}
                            </h3>
                            <span className={`${cx("mv-badge")} ${cx(`mv-badge-${badge.variant}`)}`}>
                              <span className={cx("mv-badge-dot")} aria-hidden="true" />
                              <span>{badge.label}</span>
                            </span>
                          </div>

                          <p className={cx("mv-doctor-name")}>
                            {entry.doctorName}{" "}
                            <span className={cx("mv-doctor-spec")}>· {entry.specialty}</span>
                          </p>

                          <div className={cx("mv-meta-grid")}>
                            {entry.status === "IN_CONSULTATION" ? (
                              <span className={cx("mv-meta-item")}>
                                <Icon name="check" size={16} />
                                <span>You&apos;re with the doctor now</span>
                              </span>
                            ) : (
                              <>
                                {patientsAhead !== null && (
                                  <span className={cx("mv-meta-item")}>
                                    <Icon name="user" size={16} />
                                    <span>Patients ahead: {patientsAhead}</span>
                                  </span>
                                )}
                                {waitMinutes !== null && (
                                  <span className={cx("mv-meta-item")}>
                                    <Icon name="clock" size={16} />
                                    <span>Estimated wait: {formatWait(waitMinutes)}</span>
                                  </span>
                                )}
                              </>
                            )}
                            {joinedAt && (
                              <span className={cx("mv-meta-item")}>
                                <Icon name="calendar" size={16} />
                                <span>Joined at {formatTime(joinedAt)}</span>
                              </span>
                            )}
                            {entry.clinic && (
                              <span className={cx("mv-meta-item")}>
                                <Icon name="pin" size={16} />
                                <span>
                                  {entry.clinic.address}, {entry.clinic.city}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className={cx("mv-actions")}>
                        <Link
                          href={`/queue/${entry.id}`}
                          className={`${cx("mv-btn")} ${cx("mv-btn-primary")}`}
                        >
                          Track Queue
                        </Link>
                        <button
                          type="button"
                          disabled={queueLoading}
                          className={`${cx("mv-btn")} ${cx("mv-btn-outline")}`}
                          onClick={retryQueue}
                        >
                          {queueLoading ? "Refreshing…" : "Refresh Queue Status"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {cancelTarget && (
          <Modal
            title="Cancel this appointment?"
            onClose={() => {
              if (!actionBusyId) setCancelTarget(null);
            }}
          >
            <p className={cx("mv-modal-body")}>
              Are you sure you want to cancel your appointment? This time slot will be released for
              other patients.
            </p>
            <div className={cx("mv-modal-summary")}>
              <strong>{cancelTarget.clinic.name}</strong>
              <br />
              {cancelTarget.doctor.name} · {cancelTarget.doctor.specialty}
              <br />
              {formatDateTime(cancelTarget.dateTime)}
            </div>
            <div className={cx("mv-modal-actions")}>
              <button
                type="button"
                className={`${cx("mv-btn")} ${cx("mv-btn-outline")}`}
                disabled={Boolean(actionBusyId)}
                onClick={() => setCancelTarget(null)}
              >
                Keep Appointment
              </button>
              <button
                type="button"
                className={`${cx("mv-btn")} ${cx("mv-btn-danger")}`}
                disabled={Boolean(actionBusyId)}
                onClick={() => void handleConfirmCancel()}
              >
                {actionBusyId === cancelTarget.id ? "Cancelling…" : "Confirm Cancellation"}
              </button>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}
