"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  api,
  Appointment,
  Doctor,
  formatTime,
  QueueEntry,
  StaffOverview,
  todayKey,
} from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import {
  AppointmentDetailsModal,
  formatAppointmentRef,
  formatStaffLocalDate,
  getAppointmentStatusMeta,
  sdCx,
  StaffConfirmModal,
  StaffWalkInModal,
} from "@/components/staff-shared";
import styles from "@/components/staff-appointments.module.css";

function saCx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

const subscribeNoop = () => () => {};

export function StaffAppointmentsView() {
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

  const [doctorFilter, setDoctorFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [overview, setOverview] = useState<StaffOverview | null>(null);
  const [doctorsList, setDoctorsList] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    text: string;
    queueLink?: boolean;
  } | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [detailAppointment, setDetailAppointment] = useState<Appointment | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reqRef = useRef(0);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fstaff%2Fappointments");
      return;
    }
    if (user.role !== "STAFF") {
      router.replace("/");
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF" || !activeDay) return;
    const reqId = ++reqRef.current;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setRefreshing(true);
      setLoadError("");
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
          router.replace("/login?returnTo=%2Fstaff%2Fappointments");
          return;
        }
        if (ovRes.status === 403 || docRes.status === 403) {
          router.replace("/");
          return;
        }

        if (!ovRes.ok) {
          const errJson = (await ovRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? "Unable to load clinic appointments.");
        }

        const ovData = (await ovRes.json()) as StaffOverview;
        const docData = docRes.ok
          ? ((await docRes.json().catch(() => ({}))) as { doctors?: Doctor[] })
          : { doctors: [] };

        if (reqId !== reqRef.current) return;
        setOverview(ovData);
        if (Array.isArray(docData.doctors)) {
          setDoctorsList(docData.doctors);
        }
      } catch (err: unknown) {
        if (controller.signal.aborted || reqId !== reqRef.current) return;
        setLoadError(
          err instanceof Error ? err.message : "Failed to load clinic appointments.",
        );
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
  }, [mounted, authLoading, user, activeDay, reloadTick, router]);

  const appointments = useMemo(() => overview?.appointments ?? [], [overview]);

  const doctorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of doctorsList) {
      map.set(d.id, d.name);
    }
    for (const appt of appointments) {
      map.set(appt.doctor.id, appt.doctor.name);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [doctorsList, appointments]);

  const filteredAppointments = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return appointments.filter((appt) => {
      if (doctorFilter !== "ALL" && appt.doctor.id !== doctorFilter) return false;
      if (statusFilter !== "ALL" && appt.status !== statusFilter) return false;
      if (term) {
        const patientName = (appt.patient?.name ?? "").toLowerCase();
        const patientPhone = (appt.patient?.phone ?? "").toLowerCase();
        const ref = formatAppointmentRef(appt.id).toLowerCase();
        if (!patientName.includes(term) && !patientPhone.includes(term) && !ref.includes(term)) {
          return false;
        }
      }
      return true;
    });
  }, [appointments, doctorFilter, statusFilter, searchQuery]);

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
        text: `Checked in successfully. Assigned token ${result.entry.tokenCode}.`,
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

  if (!mounted || authLoading || loading || !user || user.role !== "STAFF") {
    return (
      <section className={saCx("sa-page")} aria-label="Appointments">
        <div className={saCx("sa-container")}>
          <div className={saCx("sa-header")}>
            <div>
              <div className={sdCx("sd-skeleton")} style={{ width: 220, height: 32, marginBottom: 8 }} />
              <div className={sdCx("sd-skeleton")} style={{ width: 320, maxWidth: "100%", height: 18 }} />
            </div>
          </div>
          <div className={saCx("sa-filter-card")} style={{ height: 90 }} />
          <div className={saCx("sa-card")} style={{ height: 320 }} />
        </div>
      </section>
    );
  }

  return (
    <section className={saCx("sa-page")} aria-label="Appointments">
      <div className={saCx("sa-container")}>
        <header className={saCx("sa-header")}>
          <div>
            {overview?.clinic ? (
              <p className={sdCx("sd-clinic-meta")}>
                <span>{overview.clinic.name}</span>
                <span aria-hidden="true">·</span>
                <span>{formatStaffLocalDate(activeDay)}</span>
              </p>
            ) : null}
            <h1 className={saCx("sa-title")}>Appointments</h1>
            <p className={saCx("sa-subtitle")}>
              Manage scheduled patient visits and appointment activity.
            </p>
          </div>

          <div className={sdCx("sd-header-actions")}>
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
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {actionFeedback.queueLink ? (
                <Link href="/staff/queue" className={sdCx("sd-btn-small")}>
                  Open Queue Management
                </Link>
              ) : null}
              <button
                type="button"
                className={sdCx("sd-btn-small")}
                onClick={() => setActionFeedback(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : null}

        {/* Filters */}
        <section className={saCx("sa-filter-card")} aria-label="Filter appointments">
          <div className={saCx("sa-filter-grid")}>
            <label className={saCx("sa-field")}>
              <span className={saCx("sa-label")}>Date</span>
              <input
                type="date"
                className={saCx("sa-input")}
                value={activeDay}
                onChange={(e) => setSelectedDay(e.target.value || today)}
              />
            </label>

            <label className={saCx("sa-field")}>
              <span className={saCx("sa-label")}>Doctor</span>
              <select
                className={saCx("sa-select")}
                value={doctorFilter}
                onChange={(e) => setDoctorFilter(e.target.value)}
              >
                <option value="ALL">All Doctors</option>
                {doctorOptions.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                  </option>
                ))}
              </select>
            </label>

            <label className={saCx("sa-field")}>
              <span className={saCx("sa-label")}>Status</span>
              <select
                className={saCx("sa-select")}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="ALL">All Statuses</option>
                <option value="BOOKED">Booked</option>
                <option value="CHECKED_IN">Checked In</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="NO_SHOW">No-show</option>
              </select>
            </label>

            <label className={saCx("sa-field")}>
              <span className={saCx("sa-label")}>Patient Search</span>
              <input
                type="search"
                className={saCx("sa-input")}
                placeholder="Name, phone, or CF- ref"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>
          </div>
        </section>

        {loadError ? (
          <div className={sdCx("sd-banner-error")} role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className={sdCx("sd-btn-small")}
              onClick={() => setReloadTick((n) => n + 1)}
            >
              Retry
            </button>
          </div>
        ) : (
          <section className={saCx("sa-card")} aria-label="Appointments list">
            <div className={saCx("sa-card-head")}>
              <h2 className={saCx("sa-section-title")}>
                Scheduled Appointments ({filteredAppointments.length})
              </h2>
              <p className={saCx("sa-count-text")}>
                Complete checked-in consultations via Queue Management.
              </p>
            </div>

            {filteredAppointments.length === 0 ? (
              <div className={sdCx("sd-empty-box")}>
                <h3 className={sdCx("sd-empty-title")}>
                  {appointments.length === 0
                    ? "No appointments scheduled for this date."
                    : "No matching appointments."}
                </h3>
                <p className={sdCx("sd-empty-desc")}>
                  {appointments.length === 0
                    ? "Select another date above to inspect other clinic appointments."
                    : "Adjust your doctor, status, or patient search filters."}
                </p>
              </div>
            ) : (
              <div className={saCx("sa-table-wrap")}>
                <table className={saCx("sa-table")}>
                  <thead>
                    <tr>
                      <th scope="col">Appointment Time</th>
                      <th scope="col">Patient Name</th>
                      <th scope="col">Doctor</th>
                      <th scope="col">Reference</th>
                      <th scope="col">Status</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAppointments.map((appt) => {
                      const statusMeta = getAppointmentStatusMeta(appt.status);
                      const canCheckIn = appt.status === "BOOKED" && appt.day === today;
                      const canCancel = appt.status === "BOOKED" || appt.status === "CHECKED_IN";
                      const token = appt.queueEntries?.[0]?.tokenCode;

                      return (
                        <tr key={appt.id}>
                          <td>{formatTime(appt.dateTime)}</td>
                          <td>
                            <span className={sdCx("sd-patient-name")}>
                              {appt.patient?.name ?? "Patient"}
                            </span>
                            {appt.patient?.phone ? (
                              <span className={sdCx("sd-patient-sub")}>{appt.patient.phone}</span>
                            ) : null}
                          </td>
                          <td>
                            <span>{appt.doctor.name}</span>
                            <span className={sdCx("sd-patient-sub")}>{appt.doctor.specialty}</span>
                          </td>
                          <td>
                            <span className={saCx("sa-ref")}>{formatAppointmentRef(appt.id)}</span>
                            {token ? (
                              <span className={sdCx("sd-patient-sub")}>Token {token}</span>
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
                            <div className={saCx("sa-actions-cell")}>
                              {canCheckIn ? (
                                <button
                                  type="button"
                                  className={sdCx("sd-btn-small")}
                                  disabled={Boolean(busyId)}
                                  onClick={() => void handleCheckIn(appt.id)}
                                >
                                  {busyId === appt.id ? "Checking in…" : "Check In"}
                                </button>
                              ) : null}
                              {appt.status === "CHECKED_IN" ? (
                                <Link href="/staff/queue" className={sdCx("sd-btn-small")}>
                                  Manage in Queue
                                </Link>
                              ) : null}
                              <button
                                type="button"
                                className={sdCx("sd-btn-small")}
                                onClick={() => setDetailAppointment(appt)}
                              >
                                View Details
                              </button>
                              {canCancel ? (
                                <button
                                  type="button"
                                  className={sdCx("sd-btn-danger-small")}
                                  disabled={Boolean(busyId)}
                                  onClick={() => setCancelTarget(appt)}
                                >
                                  Cancel Appointment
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
            )}
          </section>
        )}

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
      </div>
    </section>
  );
}
