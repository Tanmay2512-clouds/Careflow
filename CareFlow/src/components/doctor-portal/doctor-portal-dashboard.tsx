"use client";

import { useEffect, useRef } from "react";
import { formatTime, formatWait } from "@/lib/careflow-client";
import { Icon } from "@/components/careflow-ui";
import { formatStaffLocalDate, getAppointmentStatusMeta } from "@/components/staff-shared";
import {
  ConsultationActionType,
  DoctorWorkspaceSnapshot,
  DoctorWorkspaceTab,
  makeCssHelper,
} from "@/components/doctor-portal/doctor-types";
import styles from "@/components/doctor-dashboard.module.css";

const drdCx = makeCssHelper(styles as Record<string, string>);
const POLL_INTERVAL_MS = 15_000;

export function DoctorPortalDashboard({
  snapshot,
  loading,
  refreshing,
  loadError,
  staleError,
  lastUpdatedAt,
  busyActionId,
  onRefresh,
  onNavigateTab,
  onQueueAction,
}: {
  snapshot: DoctorWorkspaceSnapshot | null;
  loading: boolean;
  refreshing: boolean;
  loadError: string;
  staleError: string;
  lastUpdatedAt: string | null;
  busyActionId: string | null;
  onRefresh: () => Promise<void> | void;
  onNavigateTab: (tab: DoctorWorkspaceTab) => void;
  onQueueAction: (queueId: string, action: ConsultationActionType) => Promise<void> | void;
}) {
  const inFlightRef = useRef(false);

  // 15-second visibility-aware automatic refresh hook for active queue/consultations
  useEffect(() => {
    if (!snapshot) return;
    let intervalId: number | undefined;

    const triggerPoll = () => {
      if (inFlightRef.current || refreshing || document.visibilityState !== "visible") return;
      inFlightRef.current = true;
      Promise.resolve(onRefresh()).finally(() => {
        inFlightRef.current = false;
      });
    };

    const startPolling = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      if (document.visibilityState !== "visible") return;
      intervalId = window.setInterval(triggerPoll, POLL_INTERVAL_MS);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerPoll();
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
  }, [snapshot, refreshing, onRefresh]);

  if (loading && !snapshot) {
    return (
      <section className={drdCx("drd-page")} aria-label="Doctor Dashboard Loading">
        <div className={drdCx("drd-container")}>
          <div className={drdCx("drd-stats-grid")}>
            <div className={drdCx("drd-stat-card")} style={{ height: 112 }} />
            <div className={drdCx("drd-stat-card")} style={{ height: 112 }} />
            <div className={drdCx("drd-stat-card")} style={{ height: 112 }} />
            <div className={drdCx("drd-stat-card")} style={{ height: 112 }} />
          </div>
          <div className={drdCx("drd-main-grid")}>
            <div className={drdCx("drd-card")} style={{ height: 280 }} />
            <div className={drdCx("drd-card")} style={{ height: 280 }} />
          </div>
        </div>
      </section>
    );
  }

  if (loadError && !snapshot) {
    return (
      <section className={drdCx("drd-page")} aria-label="Doctor Dashboard Unavailable">
        <div className={drdCx("drd-container")}>
          <div className={drdCx("drd-banner-error")} role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className={drdCx("drd-btn-secondary")}
              onClick={() => void onRefresh()}
            >
              Retry
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!snapshot) return null;

  const { session, stats, appointments, currentConsultation, nowServingToken, nextEligiblePatient } =
    snapshot;
  const waitingList = snapshot.queueEntries.filter((q) => q.status === "WAITING");
  const isDoctorActive = session.doctor.isActive !== false;

  return (
    <section className={drdCx("drd-page")} aria-label="Doctor Dashboard">
      <div className={drdCx("drd-container")}>
        <header className={drdCx("drd-header")}>
          <div>
            <p className={drdCx("drd-meta-line")}>
              <span>{session.doctor.name}</span>
              <span aria-hidden="true">·</span>
              <span>{session.doctor.specialty}</span>
              <span aria-hidden="true">·</span>
              <span>{session.clinic.name}</span>
              <span aria-hidden="true">·</span>
              <span>{formatStaffLocalDate(snapshot.day)}</span>
            </p>
            <h1 className={drdCx("drd-title")}>Dashboard</h1>
            <p className={drdCx("drd-subtitle")}>
              Manage your consultations and stay updated on your daily schedule.
            </p>
          </div>

          <div className={drdCx("drd-header-actions")}>
            <span
              className={`${drdCx("drd-badge")} ${
                currentConsultation
                  ? drdCx("drd-badge-info")
                  : isDoctorActive
                    ? drdCx("drd-badge-success")
                    : drdCx("drd-badge-muted")
              }`}
            >
              {currentConsultation
                ? "In Consultation"
                : isDoctorActive
                  ? "Available"
                  : "Unavailable"}
            </span>
            {lastUpdatedAt ? (
              <span className={drdCx("drd-section-desc")}>
                Updated {formatTime(lastUpdatedAt)}
              </span>
            ) : null}
            <button
              type="button"
              className={drdCx("drd-btn-secondary")}
              disabled={refreshing}
              onClick={() => void onRefresh()}
            >
              <Icon name="clock" size={16} />
              <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
            </button>
          </div>
        </header>

        {staleError ? (
          <div className={drdCx("drd-banner-warn")} role="alert">
            <p>{staleError}</p>
            <button
              type="button"
              className={drdCx("drd-btn-small")}
              onClick={() => void onRefresh()}
            >
              Retry
            </button>
          </div>
        ) : null}

        {/* Statistics Grid */}
        <div className={drdCx("drd-stats-grid")} role="region" aria-label="Consultation metrics">
          <article className={drdCx("drd-stat-card")}>
            <div className={drdCx("drd-stat-top")}>
              <span className={drdCx("drd-stat-label")}>Today&apos;s Appointments</span>
              <span className={drdCx("drd-stat-icon")} aria-hidden="true">
                <Icon name="calendar" size={20} />
              </span>
            </div>
            <p className={drdCx("drd-stat-val")}>{stats.todayAppointments}</p>
          </article>

          <article className={drdCx("drd-stat-card")}>
            <div className={drdCx("drd-stat-top")}>
              <span className={drdCx("drd-stat-label")}>Patients Waiting</span>
              <span className={drdCx("drd-stat-icon")} aria-hidden="true">
                <Icon name="clock" size={20} />
              </span>
            </div>
            <p className={drdCx("drd-stat-val")}>{stats.waitingPatients}</p>
          </article>

          <article className={drdCx("drd-stat-card")}>
            <div className={drdCx("drd-stat-top")}>
              <span className={drdCx("drd-stat-label")}>Completed Consultations</span>
              <span className={drdCx("drd-stat-icon")} aria-hidden="true">
                <Icon name="check" size={20} />
              </span>
            </div>
            <p className={drdCx("drd-stat-val")}>{stats.completedConsultations}</p>
          </article>

          <article className={drdCx("drd-stat-card")}>
            <div className={drdCx("drd-stat-top")}>
              <span className={drdCx("drd-stat-label")}>Remaining Appointments</span>
              <span className={drdCx("drd-stat-icon")} aria-hidden="true">
                <Icon name="user" size={20} />
              </span>
            </div>
            <p className={drdCx("drd-stat-val")}>{stats.remainingAppointments}</p>
          </article>
        </div>

        {/* Main 65% / 35% Content Grid */}
        <div className={drdCx("drd-main-grid")}>
          <section className={drdCx("drd-card")} aria-labelledby="dr-today-appts">
            <div className={drdCx("drd-card-head")}>
              <div>
                <h2 id="dr-today-appts" className={drdCx("drd-section-title")}>
                  Today&apos;s Appointments
                </h2>
                <p className={drdCx("drd-section-desc")}>
                  Assigned scheduled visits for today.
                </p>
              </div>
              <button
                type="button"
                className={drdCx("drd-btn-small")}
                onClick={() => onNavigateTab("appointments")}
              >
                View All Appointments
              </button>
            </div>

            {appointments.length === 0 ? (
              <div className={drdCx("drd-empty-box")}>
                <h3 className={drdCx("drd-empty-title")}>No appointments scheduled for today.</h3>
                <p className={drdCx("drd-empty-desc")}>
                  Your assigned appointments for today will appear here.
                </p>
              </div>
            ) : (
              <div className={drdCx("drd-table-wrap")}>
                <table className={drdCx("drd-table")}>
                  <thead>
                    <tr>
                      <th scope="col">Appointment Time</th>
                      <th scope="col">Patient Name</th>
                      <th scope="col">Status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {appointments.slice(0, 8).map((appt) => {
                      const meta = getAppointmentStatusMeta(appt.status);
                      return (
                        <tr key={appt.id}>
                          <td>{formatTime(appt.dateTime)}</td>
                          <td>{appt.patient?.name ?? "Patient"}</td>
                          <td>
                            <span className={`${drdCx("drd-badge")} ${drdCx("drd-badge-info")}`}>
                              {meta.label}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={drdCx("drd-btn-small")}
                              onClick={() => onNavigateTab("appointments")}
                            >
                              View Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className={drdCx("drd-side-stack")}>
            {/* Current Consultation */}
            <section
              className={`${drdCx("drd-card")} ${drdCx("drd-consult-card")}`}
              aria-labelledby="dr-current-consult"
            >
              <div className={drdCx("drd-card-head")} style={{ marginBottom: 12 }}>
                <h2 id="dr-current-consult" className={drdCx("drd-section-title")}>
                  Current Consultation
                </h2>
                {currentConsultation ? (
                  <span className={`${drdCx("drd-badge")} ${drdCx("drd-badge-success")}`}>
                    In Consultation
                  </span>
                ) : null}
              </div>

              {!currentConsultation ? (
                <div className={drdCx("drd-empty-box")}>
                  <h3 className={drdCx("drd-empty-title")}>No active consultation</h3>
                  <p className={drdCx("drd-empty-desc")}>
                    Your current patient will appear here when a consultation begins.
                  </p>
                </div>
              ) : (
                <>
                  <p className={drdCx("drd-consult-patient")}>
                    {currentConsultation.patientName}
                  </p>
                  <p className={drdCx("drd-consult-token")}>{currentConsultation.tokenCode}</p>
                  <div className={drdCx("drd-consult-meta")}>
                    <span>
                      Visit Type:{" "}
                      {currentConsultation.type === "WALK_IN" ? "Walk-in" : "Appointment"}
                    </span>
                    {currentConsultation.startedAt ? (
                      <span>Started at: {formatTime(currentConsultation.startedAt)}</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className={drdCx("drd-btn-primary")}
                    style={{ width: "100%" }}
                    disabled={Boolean(busyActionId)}
                    onClick={() => void onQueueAction(currentConsultation.id, "COMPLETE")}
                  >
                    {busyActionId === currentConsultation.id
                      ? "Completing Consultation…"
                      : "Complete Consultation"}
                  </button>
                </>
              )}
            </section>

            {/* Patient Queue Overview */}
            <section className={drdCx("drd-card")} aria-labelledby="dr-queue-overview">
              <div className={drdCx("drd-card-head")}>
                <div>
                  <h2 id="dr-queue-overview" className={drdCx("drd-section-title")}>
                    Patient Queue
                  </h2>
                  <p className={drdCx("drd-section-desc")}>
                    Current serving token: {nowServingToken ?? "None"}
                  </p>
                </div>
                <button
                  type="button"
                  className={drdCx("drd-btn-small")}
                  onClick={() => onNavigateTab("queue")}
                >
                  View Patient Queue
                </button>
              </div>

              {waitingList.length === 0 ? (
                <div className={drdCx("drd-empty-box")}>
                  <h3 className={drdCx("drd-empty-title")}>No patients waiting</h3>
                  <p className={drdCx("drd-empty-desc")}>
                    Checked-in and walk-in patients assigned to you appear here.
                  </p>
                </div>
              ) : (
                <>
                  <p className={drdCx("drd-section-desc")} style={{ marginBottom: 14 }}>
                    Next eligible: <strong>{nextEligiblePatient?.patientName}</strong> (
                    {nextEligiblePatient?.tokenCode} ·{" "}
                    {formatWait(nextEligiblePatient?.estimatedWaitMinutes ?? 0)})
                  </p>
                  {nextEligiblePatient ? (
                    <button
                      type="button"
                      className={drdCx("drd-btn-primary")}
                      style={{ width: "100%" }}
                      disabled={Boolean(busyActionId)}
                      onClick={() => void onQueueAction(nextEligiblePatient.id, "START")}
                    >
                      {busyActionId === nextEligiblePatient.id
                        ? "Calling Next Patient…"
                        : `Call Next Patient (${nextEligiblePatient.tokenCode})`}
                    </button>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </div>
      </div>
    </section>
  );
}
