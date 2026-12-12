"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  api,
  Appointment,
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
  AppointmentDetailsModal,
  formatStaffLocalDate,
  getAppointmentStatusMeta,
  sdCx,
  StaffConfirmModal,
  StaffWalkInModal,
} from "@/components/staff-shared";
import { makeCssHelper } from "@/components/doctor-portal/doctor-types";
import styles from "@/components/clinic-dashboard.module.css";

const cdshCx = makeCssHelper(styles as Record<string, string>);
const POLL_INTERVAL_MS = 15_000;
const subscribeNoop = () => () => {};

export type DoctorScheduleSummary = {
  hoursLabel: string;
  statusLabel: string;
  badgeVariant: "cdsh-badge-success" | "cdsh-badge-info" | "cdsh-badge-warning" | "cdsh-badge-muted";
  scheduledToday: boolean;
};

export function deriveDoctorScheduleStatus(
  doctor: Doctor,
  dayKey: string,
  nowHHMM: string,
  inConsultationDoctorIds: Set<string>,
): DoctorScheduleSummary {
  if (doctor.isActive === false) {
    return {
      hoursLabel: "Roster inactive",
      statusLabel: "Inactive",
      badgeVariant: "cdsh-badge-muted",
      scheduledToday: false,
    };
  }

  const dayOfWeek = /^\d{4}-\d{2}-\d{2}$/.test(dayKey)
    ? new Date(`${dayKey}T00:00:00`).getDay()
    : new Date().getDay();

  const todayBlocks = (doctor.schedules ?? [])
    .filter((s) => s.isActive !== false && s.dayOfWeek === dayOfWeek)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  if (inConsultationDoctorIds.has(doctor.id)) {
    return {
      hoursLabel:
        todayBlocks.length > 0
          ? todayBlocks.map((b) => `${b.startTime} – ${b.endTime}`).join(", ")
          : "Active consultation",
      statusLabel: "In Consultation",
      badgeVariant: "cdsh-badge-success",
      scheduledToday: true,
    };
  }

  if (todayBlocks.length === 0) {
    return {
      hoursLabel: "Not scheduled today",
      statusLabel: "Off Today",
      badgeVariant: "cdsh-badge-muted",
      scheduledToday: false,
    };
  }

  const hoursLabel = todayBlocks.map((b) => `${b.startTime} – ${b.endTime}`).join(", ");
  const withinCurrentBlock = todayBlocks.some(
    (b) => nowHHMM >= b.startTime && nowHHMM < b.endTime,
  );

  return {
    hoursLabel,
    statusLabel: withinCurrentBlock ? "Within Scheduled Hours" : "Scheduled Today",
    badgeVariant: withinCurrentBlock ? "cdsh-badge-info" : "cdsh-badge-warning",
    scheduledToday: true,
  };
}

export function sortAppointmentsChronologically(appointments: Appointment[]): Appointment[] {
  return [...appointments].sort(
    (a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime(),
  );
}

export function ClinicOverviewContent({
  today,
  nowHHMM,
  overview,
  doctorsList,
  doctorsLoaded,
  doctorsError,
  loading,
  refreshing,
  fatalError,
  refreshError,
  actionFeedback,
  lastUpdatedAt,
  busyId,
  onRefresh,
  onOpenWalkIn,
  onCheckIn,
  onSelectDetail,
  onRequestCancel,
  onCallNextPatient,
  onDismissFeedback,
}: {
  today: string;
  nowHHMM: string;
  overview: StaffOverview | null;
  doctorsList: Doctor[];
  doctorsLoaded: boolean;
  doctorsError: string;
  loading: boolean;
  refreshing: boolean;
  fatalError: string;
  refreshError: string;
  actionFeedback: { type: "success" | "error"; text: string; queueLink?: boolean } | null;
  lastUpdatedAt: string | null;
  busyId: string | null;
  onRefresh: () => void;
  onOpenWalkIn: () => void;
  onCheckIn: (appointmentId: string) => void;
  onSelectDetail: (appt: Appointment) => void;
  onRequestCancel: (appt: Appointment) => void;
  onCallNextPatient: () => void;
  onDismissFeedback: () => void;
}) {
  if (loading && !overview) {
    return (
      <section className={cdshCx("cdsh-page")} aria-label="Clinic Overview Loading">
        <div className={cdshCx("cdsh-container")}>
          <div className={cdshCx("cdsh-header")}>
            <div>
              <div
                className={cdshCx("cdsh-skeleton")}
                style={{ width: 220, height: 14, marginBottom: 10 }}
              />
              <div
                className={cdshCx("cdsh-skeleton")}
                style={{ width: 240, height: 32, marginBottom: 8 }}
              />
              <div
                className={cdshCx("cdsh-skeleton")}
                style={{ width: 300, maxWidth: "100%", height: 18 }}
              />
            </div>
          </div>
          <div className={cdshCx("cdsh-stats-grid")}>
            <div className={cdshCx("cdsh-stat-card")} style={{ height: 132 }} />
            <div className={cdshCx("cdsh-stat-card")} style={{ height: 132 }} />
            <div className={cdshCx("cdsh-stat-card")} style={{ height: 132 }} />
            <div className={cdshCx("cdsh-stat-card")} style={{ height: 132 }} />
          </div>
          <div className={cdshCx("cdsh-main-grid")}>
            <div className={cdshCx("cdsh-card")} style={{ height: 300 }} />
            <div className={cdshCx("cdsh-card")} style={{ height: 300 }} />
          </div>
        </div>
      </section>
    );
  }

  if (fatalError && !overview) {
    return (
      <section className={cdshCx("cdsh-page")} aria-label="Clinic Overview Unavailable">
        <div className={cdshCx("cdsh-container")}>
          <header className={cdshCx("cdsh-header")}>
            <div>
              <h1 className={cdshCx("cdsh-title")}>Clinic Overview</h1>
              <p className={cdshCx("cdsh-subtitle")}>
                Monitor and manage today&apos;s clinic operations.
              </p>
            </div>
          </header>
          <div className={cdshCx("cdsh-banner-error")} role="alert">
            <p>{fatalError}</p>
            <button
              type="button"
              className={cdshCx("cdsh-btn-secondary")}
              onClick={onRefresh}
            >
              Retry
            </button>
          </div>
        </div>
      </section>
    );
  }

  const stats = overview?.stats;
  const activeDay = overview?.day ?? today;
  const appointments = sortAppointmentsChronologically(overview?.appointments ?? []);
  const nowServing = overview?.queue.nowServing ?? [];
  const waitingEntries = overview?.queue.waiting ?? [];
  const nextWaiting = waitingEntries[0] ?? null;
  const inConsultationDoctorIds = new Set(nowServing.map((entry) => entry.doctorId));

  const doctorRows = doctorsList.map((doc) => ({
    doctor: doc,
    summary: deriveDoctorScheduleStatus(doc, activeDay, nowHHMM, inConsultationDoctorIds),
  }));
  const scheduledTodayCount = doctorRows.filter((d) => d.summary.scheduledToday).length;

  const queueStatusLabel =
    nowServing.length > 0
      ? "In Consultation"
      : waitingEntries.length > 0
        ? "Patients Waiting"
        : "Queue Clear";
  const queueStatusClass =
    nowServing.length > 0
      ? "cdsh-badge-success"
      : waitingEntries.length > 0
        ? "cdsh-badge-warning"
        : "cdsh-badge-muted";

  return (
    <section className={cdshCx("cdsh-page")} aria-label="Clinic Overview">
      <div className={cdshCx("cdsh-container")}>
        {/* 1. Dashboard Heading & Clinic Context */}
        <header className={cdshCx("cdsh-header")}>
          <div>
            <p className={cdshCx("cdsh-context-line")}>
              {overview?.clinic.name ? (
                <>
                  <span className={cdshCx("cdsh-clinic-tag")}>{overview.clinic.name}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span>{formatStaffLocalDate(activeDay)}</span>
            </p>
            <h1 className={cdshCx("cdsh-title")}>Clinic Overview</h1>
            <p className={cdshCx("cdsh-subtitle")}>
              Monitor and manage today&apos;s clinic operations.
            </p>
          </div>

          <div className={cdshCx("cdsh-header-actions")}>
            {lastUpdatedAt ? (
              <span className={cdshCx("cdsh-updated-text")}>
                Updated {formatTime(lastUpdatedAt)}
              </span>
            ) : null}
            <button
              type="button"
              className={cdshCx("cdsh-btn-secondary")}
              disabled={refreshing}
              aria-label="Refresh clinic overview"
              onClick={onRefresh}
            >
              <Icon name="clock" size={16} />
              <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
            </button>
          </div>
        </header>

        {refreshError ? (
          <div className={cdshCx("cdsh-banner-warn")} role="alert">
            <p>
              {refreshError}
              {lastUpdatedAt
                ? ` Showing data from ${formatTime(lastUpdatedAt)} — information may be outdated.`
                : ""}
            </p>
            <button
              type="button"
              className={cdshCx("cdsh-btn-small")}
              disabled={refreshing}
              onClick={onRefresh}
            >
              Retry
            </button>
          </div>
        ) : null}

        {actionFeedback ? (
          <div
            className={
              actionFeedback.type === "success"
                ? cdshCx("cdsh-banner-success")
                : cdshCx("cdsh-banner-error")
            }
            role={actionFeedback.type === "error" ? "alert" : "status"}
          >
            <p>{actionFeedback.text}</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {actionFeedback.queueLink ? (
                <Link href="/staff/queue" className={cdshCx("cdsh-btn-small")}>
                  Open Queue Management
                </Link>
              ) : null}
              <button
                type="button"
                className={cdshCx("cdsh-btn-small")}
                onClick={onDismissFeedback}
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : null}

        {/* 2. Key Operational Statistics */}
        <div
          className={cdshCx("cdsh-stats-grid")}
          role="region"
          aria-label="Key Operational Statistics"
        >
          <article className={cdshCx("cdsh-stat-card")}>
            <div className={cdshCx("cdsh-stat-top")}>
              <span className={cdshCx("cdsh-stat-label")}>Today&apos;s Appointments</span>
              <span className={cdshCx("cdsh-stat-icon")} aria-hidden="true">
                <Icon name="calendar" size={22} />
              </span>
            </div>
            <p
              className={`${cdshCx("cdsh-stat-val")} ${
                typeof stats?.appointments !== "number" ? cdshCx("cdsh-stat-val-muted") : ""
              }`}
            >
              {typeof stats?.appointments === "number" ? stats.appointments : "Unavailable"}
            </p>
            <p className={cdshCx("cdsh-stat-hint")}>
              {typeof stats?.booked === "number" && typeof stats?.checkedIn === "number"
                ? `${stats.booked} booked · ${stats.checkedIn} checked in`
                : "Scheduled visits count unavailable"}
            </p>
          </article>

          <article className={cdshCx("cdsh-stat-card")}>
            <div className={cdshCx("cdsh-stat-top")}>
              <span className={cdshCx("cdsh-stat-label")}>Patients Waiting</span>
              <span className={cdshCx("cdsh-stat-icon")} aria-hidden="true">
                <Icon name="clock" size={22} />
              </span>
            </div>
            <p
              className={`${cdshCx("cdsh-stat-val")} ${
                typeof stats?.waiting !== "number" ? cdshCx("cdsh-stat-val-muted") : ""
              }`}
            >
              {typeof stats?.waiting === "number" ? stats.waiting : "Unavailable"}
            </p>
            <p className={cdshCx("cdsh-stat-hint")}>
              {typeof stats?.inConsultation === "number"
                ? `${stats.inConsultation} in consultation`
                : "Queue waiting count unavailable"}
            </p>
          </article>

          <article className={cdshCx("cdsh-stat-card")}>
            <div className={cdshCx("cdsh-stat-top")}>
              <span className={cdshCx("cdsh-stat-label")}>Completed Visits Today</span>
              <span className={cdshCx("cdsh-stat-icon")} aria-hidden="true">
                <Icon name="check" size={22} />
              </span>
            </div>
            <p
              className={`${cdshCx("cdsh-stat-val")} ${
                typeof stats?.completed !== "number" ? cdshCx("cdsh-stat-val-muted") : ""
              }`}
            >
              {typeof stats?.completed === "number" ? stats.completed : "Unavailable"}
            </p>
            <p className={cdshCx("cdsh-stat-hint")}>
              {typeof stats?.completedAppointments === "number"
                ? `Completed queue visits · ${stats.completedAppointments} completed appts`
                : "Completed consultations today"}
            </p>
          </article>

          <article className={cdshCx("cdsh-stat-card")}>
            <div className={cdshCx("cdsh-stat-top")}>
              <span className={cdshCx("cdsh-stat-label")}>Available Doctors</span>
              <span className={cdshCx("cdsh-stat-icon")} aria-hidden="true">
                <Icon name="user" size={22} />
              </span>
            </div>
            <p
              className={`${cdshCx("cdsh-stat-val")} ${
                !doctorsLoaded && typeof overview?.doctors !== "number"
                  ? cdshCx("cdsh-stat-val-muted")
                  : ""
              }`}
            >
              {doctorsLoaded
                ? scheduledTodayCount
                : typeof overview?.doctors === "number"
                  ? overview.doctors
                  : "Unavailable"}
            </p>
            <p className={cdshCx("cdsh-stat-hint")}>
              {doctorsLoaded
                ? `Scheduled today · ${overview?.doctors ?? doctorsList.filter((d) => d.isActive !== false).length} active on roster`
                : doctorsError
                  ? "Active roster (today's schedule unavailable)"
                  : "Active doctors on roster"}
            </p>
          </article>
        </div>

        {/* 3. Quick Operational Actions */}
        <section className={cdshCx("cdsh-quick-section")} aria-label="Quick Operational Actions">
          <p className={cdshCx("cdsh-quick-label")}>Quick Actions</p>
          <div className={cdshCx("cdsh-quick-actions")}>
            <button
              type="button"
              className={cdshCx("cdsh-btn-primary")}
              onClick={onOpenWalkIn}
            >
              <Icon name="plus" size={16} />
              <span>Register Walk-in</span>
            </button>
            <Link href="/staff/queue" className={cdshCx("cdsh-btn-secondary")}>
              <Icon name="clock" size={16} />
              <span>Manage Queue</span>
            </Link>
            <Link href="/staff/appointments" className={cdshCx("cdsh-btn-secondary")}>
              <Icon name="calendar" size={16} />
              <span>View Appointments</span>
            </Link>
            <Link href="/staff/doctors/new" className={cdshCx("cdsh-btn-secondary")}>
              <Icon name="user" size={16} />
              <span>Add Doctor</span>
            </Link>
          </div>
        </section>

        {/* 4 & 5. Two-Column Operational Area (65% Today's Appointments + 35% Live Queue Overview) */}
        <div className={cdshCx("cdsh-main-grid")}>
          <section className={cdshCx("cdsh-card")} aria-labelledby="today-appts-heading">
            <div className={cdshCx("cdsh-card-head")}>
              <div>
                <h2 id="today-appts-heading" className={cdshCx("cdsh-section-title")}>
                  Today&apos;s Appointments
                </h2>
                <p className={cdshCx("cdsh-section-desc")}>
                  Scheduled visits ordered chronologically.
                </p>
              </div>
              <Link href="/staff/appointments" className={cdshCx("cdsh-link")}>
                <span>View All Appointments</span>
                <Icon name="arrow" size={16} />
              </Link>
            </div>

            {appointments.length === 0 ? (
              <div className={cdshCx("cdsh-empty-box")}>
                <h3 className={cdshCx("cdsh-empty-title")}>No appointments scheduled for today.</h3>
                <p className={cdshCx("cdsh-empty-desc")}>
                  Scheduled patient visits for today will appear here automatically.
                </p>
              </div>
            ) : (
              <>
                <div className={cdshCx("cdsh-table-wrap")}>
                  <table className={cdshCx("cdsh-table")}>
                    <thead>
                      <tr>
                        <th scope="col">Time</th>
                        <th scope="col">Patient</th>
                        <th scope="col">Doctor</th>
                        <th scope="col">Status</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {appointments.slice(0, 8).map((appt) => {
                        const statusMeta = getAppointmentStatusMeta(appt.status);
                        const isToday = appt.day === today;
                        const canCheckIn = appt.status === "BOOKED" && isToday;
                        const canCancel = appt.status === "BOOKED" || appt.status === "CHECKED_IN";
                        const token = appt.queueEntries?.[0]?.tokenCode;

                        return (
                          <tr key={appt.id}>
                            <td>{formatTime(appt.dateTime)}</td>
                            <td>
                              <span className={cdshCx("cdsh-patient-name")}>
                                {appt.patient?.name ?? "Patient"}
                              </span>
                              {token ? (
                                <span className={cdshCx("cdsh-patient-sub")}>Token {token}</span>
                              ) : null}
                            </td>
                            <td>{appt.doctor.name}</td>
                            <td>
                              <span className={`${sdCx("sd-badge")} ${sdCx(statusMeta.badgeClass)}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td>
                              <div className={cdshCx("cdsh-row-actions")}>
                                {canCheckIn ? (
                                  <button
                                    type="button"
                                    className={cdshCx("cdsh-btn-small")}
                                    disabled={Boolean(busyId)}
                                    onClick={() => onCheckIn(appt.id)}
                                  >
                                    {busyId === appt.id ? "Checking in…" : "Check In"}
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className={cdshCx("cdsh-btn-small")}
                                  onClick={() => onSelectDetail(appt)}
                                >
                                  View Details
                                </button>
                                {canCancel ? (
                                  <button
                                    type="button"
                                    className={cdshCx("cdsh-btn-danger-small")}
                                    disabled={Boolean(busyId)}
                                    onClick={() => onRequestCancel(appt)}
                                  >
                                    Cancel
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Responsive Appointment Cards for Mobile (< 640px) */}
                <div className={cdshCx("cdsh-mobile-appts")}>
                  {appointments.slice(0, 8).map((appt) => {
                    const statusMeta = getAppointmentStatusMeta(appt.status);
                    const isToday = appt.day === today;
                    const canCheckIn = appt.status === "BOOKED" && isToday;
                    const canCancel = appt.status === "BOOKED" || appt.status === "CHECKED_IN";
                    const token = appt.queueEntries?.[0]?.tokenCode;

                    return (
                      <article key={appt.id} className={cdshCx("cdsh-mobile-appt-card")}>
                        <div className={cdshCx("cdsh-mobile-appt-top")}>
                          <div>
                            <span className={cdshCx("cdsh-patient-name")}>
                              {appt.patient?.name ?? "Patient"}
                            </span>
                            <p className={cdshCx("cdsh-mobile-appt-meta")}>
                              {formatTime(appt.dateTime)} · {appt.doctor.name}
                              {token ? ` · Token ${token}` : ""}
                            </p>
                          </div>
                          <span className={`${sdCx("sd-badge")} ${sdCx(statusMeta.badgeClass)}`}>
                            {statusMeta.label}
                          </span>
                        </div>
                        <div className={cdshCx("cdsh-row-actions")}>
                          {canCheckIn ? (
                            <button
                              type="button"
                              className={cdshCx("cdsh-btn-small")}
                              disabled={Boolean(busyId)}
                              onClick={() => onCheckIn(appt.id)}
                            >
                              {busyId === appt.id ? "Checking in…" : "Check In"}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={cdshCx("cdsh-btn-small")}
                            onClick={() => onSelectDetail(appt)}
                          >
                            View Details
                          </button>
                          {canCancel ? (
                            <button
                              type="button"
                              className={cdshCx("cdsh-btn-danger-small")}
                              disabled={Boolean(busyId)}
                              onClick={() => onRequestCancel(appt)}
                            >
                              Cancel
                            </button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <section className={cdshCx("cdsh-card")} aria-labelledby="live-queue-heading">
            <div className={cdshCx("cdsh-card-head")}>
              <div>
                <h2 id="live-queue-heading" className={cdshCx("cdsh-section-title")}>
                  Live Queue Overview
                </h2>
                <p className={cdshCx("cdsh-section-desc")}>Clinic queue summary</p>
              </div>
              <Link href="/staff/queue" className={cdshCx("cdsh-link")}>
                <span>Manage Queue</span>
                <Icon name="arrow" size={16} />
              </Link>
            </div>

            <div className={cdshCx("cdsh-queue-status-row")}>
              <span className={`${cdshCx("cdsh-badge")} ${cdshCx(queueStatusClass)}`}>
                {queueStatusLabel}
              </span>
              {lastUpdatedAt ? (
                <span className={cdshCx("cdsh-updated-text")} aria-live="polite">
                  Updated {formatTime(lastUpdatedAt)}
                </span>
              ) : null}
            </div>

            <div className={cdshCx("cdsh-now-serving-box")}>
              <p className={cdshCx("cdsh-now-serving-label")}>
                {nowServing.length > 1 ? "Current Serving Tokens" : "Current Serving Token"}
              </p>
              {nowServing.length === 0 ? (
                <p className={cdshCx("cdsh-section-desc")}>None currently serving</p>
              ) : (
                <div className={cdshCx("cdsh-serving-list")}>
                  {nowServing.map((entry) => (
                    <div key={entry.id} className={cdshCx("cdsh-serving-row")}>
                      <div>
                        <span className={cdshCx("cdsh-serving-token")}>{entry.tokenCode}</span>
                        <span className={cdshCx("cdsh-patient-sub")}>
                          {entry.patientName} · {entry.doctorName}
                        </span>
                      </div>
                      <span className={`${cdshCx("cdsh-badge")} ${cdshCx("cdsh-badge-success")}`}>
                        In Consultation
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={cdshCx("cdsh-queue-metrics")}>
              <div className={cdshCx("cdsh-queue-mini")}>
                <strong>{waitingEntries.length}</strong>
                <span>Waiting Patients</span>
              </div>
              <div className={cdshCx("cdsh-queue-mini")}>
                <strong>{nowServing.length}</strong>
                <span>In Consultation</span>
              </div>
            </div>

            {waitingEntries.length === 0 ? (
              <div className={cdshCx("cdsh-empty-box")} style={{ padding: "20px 16px" }}>
                <h3 className={cdshCx("cdsh-empty-title")}>Queue is clear</h3>
                <p className={cdshCx("cdsh-empty-desc")}>No patients are waiting right now.</p>
              </div>
            ) : nextWaiting ? (
              <>
                <div className={cdshCx("cdsh-next-token-card")}>
                  <div style={{ minWidth: 0 }}>
                    <span className={cdshCx("cdsh-patient-sub")} style={{ marginTop: 0 }}>
                      Next Waiting Token
                    </span>
                    <span className={cdshCx("cdsh-patient-name")}>{nextWaiting.patientName}</span>
                    <span className={cdshCx("cdsh-patient-sub")}>
                      {nextWaiting.doctorName} · {formatWait(nextWaiting.estimatedWaitMinutes)}
                    </span>
                  </div>
                  <span className={cdshCx("cdsh-token-chip")}>{nextWaiting.tokenCode}</span>
                </div>

                <button
                  type="button"
                  className={cdshCx("cdsh-btn-primary")}
                  style={{ width: "100%" }}
                  disabled={Boolean(busyId)}
                  onClick={onCallNextPatient}
                >
                  <span>
                    {busyId === nextWaiting.id
                      ? "Calling Next Patient…"
                      : `Call Next Patient (${nextWaiting.tokenCode})`}
                  </span>
                  <Icon name="arrow" size={16} />
                </button>
              </>
            ) : null}
          </section>
        </div>

        {/* 6. Doctor Availability Overview */}
        <section className={cdshCx("cdsh-card")} aria-labelledby="doctor-availability-heading">
          <div className={cdshCx("cdsh-card-head")}>
            <div>
              <h2 id="doctor-availability-heading" className={cdshCx("cdsh-section-title")}>
                Doctor Availability Overview
              </h2>
              <p className={cdshCx("cdsh-section-desc")}>
                Based on configured weekly schedules and active consultations.
              </p>
            </div>
            <Link href="/staff/doctors" className={cdshCx("cdsh-link")}>
              <span>View Doctors</span>
              <Icon name="arrow" size={16} />
            </Link>
          </div>

          {doctorsError ? (
            <div className={cdshCx("cdsh-banner-warn")} role="alert">
              <p>{doctorsError}</p>
              <button
                type="button"
                className={cdshCx("cdsh-btn-small")}
                disabled={refreshing}
                onClick={onRefresh}
              >
                Retry
              </button>
            </div>
          ) : doctorsList.length === 0 ? (
            <div className={cdshCx("cdsh-empty-box")}>
              <h3 className={cdshCx("cdsh-empty-title")}>No doctors registered</h3>
              <p className={cdshCx("cdsh-empty-desc")}>
                Add doctors and weekly consultation hours to enable booking and queues.
              </p>
            </div>
          ) : (
            <div className={cdshCx("cdsh-doctors-grid")}>
              {doctorRows.slice(0, 6).map(({ doctor, summary }) => (
                <article key={doctor.id} className={cdshCx("cdsh-doctor-item")}>
                  <div className={cdshCx("cdsh-doctor-top")}>
                    <div style={{ minWidth: 0 }}>
                      <h3 className={cdshCx("cdsh-doctor-name")}>{doctor.name}</h3>
                      <p className={cdshCx("cdsh-doctor-spec")}>{doctor.specialty}</p>
                    </div>
                    <span className={`${cdshCx("cdsh-badge")} ${cdshCx(summary.badgeVariant)}`}>
                      {summary.statusLabel}
                    </span>
                  </div>
                  <p className={cdshCx("cdsh-doctor-hours")}>Today: {summary.hoursLabel}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

export function StaffDashboardView() {
  const router = useRouter();
  const { user, authLoading } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const today = useMemo(() => (mounted ? todayKey() : ""), [mounted]);
  const nowHHMM = useMemo(() => {
    if (!mounted) return "";
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }, [mounted]);

  const [overview, setOverview] = useState<StaffOverview | null>(null);
  const [doctorsList, setDoctorsList] = useState<Doctor[]>([]);
  const [doctorsLoaded, setDoctorsLoaded] = useState(false);
  const [doctorsError, setDoctorsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fatalError, setFatalError] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    text: string;
    queueLink?: boolean;
  } | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [walkInOpen, setWalkInOpen] = useState(false);
  const [detailAppointment, setDetailAppointment] = useState<Appointment | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fstaff%2Fdashboard");
      return;
    }
    if (user.role !== "STAFF") {
      router.replace("/");
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF" || !today) return;
    if (inFlightRef.current) return;

    let cancelled = false;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setRefreshing(true);

      try {
        const [ovRes, docRes] = await Promise.all([
          fetch(`/api/staff/overview?day=${encodeURIComponent(today)}`, {
            credentials: "same-origin",
            signal: controller.signal,
          }),
          fetch("/api/staff/doctors", {
            credentials: "same-origin",
            signal: controller.signal,
          }),
        ]);

        if (ovRes.status === 401 || docRes.status === 401) {
          router.replace("/login?returnTo=%2Fstaff%2Fdashboard");
          return;
        }
        if (ovRes.status === 403 || docRes.status === 403) {
          router.replace("/");
          return;
        }

        if (!ovRes.ok) {
          const errJson = (await ovRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? "Unable to load clinic operations.");
        }

        const ovData = (await ovRes.json()) as StaffOverview;
        let nextDoctors: Doctor[] | null = null;
        let nextDocError = "";

        if (docRes.ok) {
          const docData = (await docRes.json().catch(() => null)) as { doctors?: Doctor[] } | null;
          nextDoctors = Array.isArray(docData?.doctors) ? docData.doctors : [];
        } else {
          nextDocError = "Doctor schedule data is temporarily unavailable.";
        }

        if (cancelled) return;

        setOverview(ovData);
        if (nextDoctors !== null) {
          setDoctorsList(nextDoctors);
          setDoctorsLoaded(true);
          setDoctorsError("");
        } else {
          setDoctorsError(nextDocError);
        }
        hasLoadedRef.current = true;
        setFatalError("");
        setRefreshError("");
        setLastUpdatedAt(new Date().toISOString());
      } catch (err: unknown) {
        if (cancelled || controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : "Failed to refresh clinic operations.";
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
  }, [mounted, authLoading, user, today, reloadTick, router]);

  // Existing 15-second visibility-aware automatic refresh
  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF") return;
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
  }, [mounted, authLoading, user]);

  const handleManualRefresh = () => {
    if (inFlightRef.current || refreshing) return;
    setReloadTick((n) => n + 1);
  };

  const handleCheckIn = async (appointmentId: string) => {
    if (busyId) return;
    setBusyId(appointmentId);
    setActionFeedback(null);
    try {
      const result = await api<{ entry: QueueEntry }>(
        `/api/appointments/${encodeURIComponent(appointmentId)}/checkin`,
        { method: "POST" },
      );
      setActionFeedback({
        type: "success",
        text: `Patient checked in. Token ${result.entry.tokenCode} issued.`,
        queueLink: true,
      });
      setReloadTick((n) => n + 1);
    } catch (err: unknown) {
      setActionFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not check in appointment.",
      });
      setReloadTick((n) => n + 1);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget || busyId) return;
    const targetId = cancelTarget.id;
    setBusyId(targetId);
    setActionFeedback(null);
    try {
      await api(`/api/appointments/${encodeURIComponent(targetId)}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "cancel" }),
      });
      setCancelTarget(null);
      setActionFeedback({ type: "success", text: "Appointment cancelled." });
      setReloadTick((n) => n + 1);
    } catch (err: unknown) {
      setActionFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not cancel appointment.",
      });
      setCancelTarget(null);
      setReloadTick((n) => n + 1);
    } finally {
      setBusyId(null);
    }
  };

  const handleCallNextPatient = async () => {
    const nextEntry = overview?.queue.waiting?.[0];
    if (!nextEntry || busyId) return;
    setBusyId(nextEntry.id);
    setActionFeedback(null);
    try {
      await api(`/api/queue/${encodeURIComponent(nextEntry.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "START" }),
      });
      setActionFeedback({
        type: "success",
        text: `Token ${nextEntry.tokenCode} (${nextEntry.patientName}) called for ${nextEntry.doctorName}.`,
      });
      setReloadTick((n) => n + 1);
    } catch (err: unknown) {
      setActionFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not call next patient.",
      });
      setReloadTick((n) => n + 1);
    } finally {
      setBusyId(null);
    }
  };

  const effectiveLoading = !mounted || authLoading || loading || !user || user.role !== "STAFF";

  return (
    <>
      <ClinicOverviewContent
        today={today}
        nowHHMM={nowHHMM}
        overview={overview}
        doctorsList={doctorsList}
        doctorsLoaded={doctorsLoaded}
        doctorsError={doctorsError}
        loading={effectiveLoading}
        refreshing={refreshing}
        fatalError={fatalError}
        refreshError={refreshError}
        actionFeedback={actionFeedback}
        lastUpdatedAt={lastUpdatedAt}
        busyId={busyId}
        onRefresh={handleManualRefresh}
        onOpenWalkIn={() => setWalkInOpen(true)}
        onCheckIn={(id) => void handleCheckIn(id)}
        onSelectDetail={setDetailAppointment}
        onRequestCancel={setCancelTarget}
        onCallNextPatient={() => void handleCallNextPatient()}
        onDismissFeedback={() => setActionFeedback(null)}
      />

      {walkInOpen ? (
        <StaffWalkInModal
          doctors={doctorsList}
          onClose={() => setWalkInOpen(false)}
          onSuccess={(entry) => {
            setActionFeedback({
              type: "success",
              text: `Walk-in registered for ${entry.patientName}. Token ${entry.tokenCode} issued.`,
              queueLink: true,
            });
            setReloadTick((n) => n + 1);
          }}
        />
      ) : null}

      {detailAppointment ? (
        <AppointmentDetailsModal
          appointment={detailAppointment}
          onClose={() => setDetailAppointment(null)}
        />
      ) : null}

      {cancelTarget ? (
        <StaffConfirmModal
          title="Cancel this appointment?"
          description={`Are you sure you want to cancel ${cancelTarget.patient?.name ?? "this patient"}'s appointment with ${cancelTarget.doctor.name}? Any linked active queue token will also be cancelled.`}
          confirmLabel="Cancel Appointment"
          busy={busyId === cancelTarget.id}
          onConfirm={() => void handleConfirmCancel()}
          onClose={() => setCancelTarget(null)}
        />
      ) : null}
    </>
  );
}
