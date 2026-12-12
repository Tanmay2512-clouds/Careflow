"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  api,
  Appointment,
  Doctor,
  formatTime,
  getUserInitials,
  Schedule,
  StaffOverview,
  todayKey,
} from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import {
  buildDoctorUpdatePayload,
  dfCx,
  dlCx,
  DoctorProfileForm,
  isDoctorScheduledToday,
  summarizeDoctorSchedule,
} from "@/components/doctor-helpers";
import { DoctorScheduleEditor } from "@/components/doctor-schedule-editor";
import { getAppointmentStatusMeta, sdCx, StaffConfirmModal } from "@/components/staff-shared";
import styles from "@/components/doctor-details.module.css";

function ddCx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

type DetailTab = "overview" | "schedule" | "appointments";
const subscribeNoop = () => () => {};

export function DoctorDetailsView({ doctorId }: { doctorId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const today = useMemo(() => (mounted ? todayKey() : ""), [mounted]);
  const todayDow = useMemo(() => (mounted ? new Date().getDay() : -1), [mounted]);

  const tabParam = searchParams.get("tab");
  const modeParam = searchParams.get("mode");
  const initialTab: DetailTab =
    tabParam === "schedule" || tabParam === "appointments" ? tabParam : "overview";

  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab);
  const [editMode, setEditMode] = useState(modeParam === "edit");

  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [apptDay, setApptDay] = useState("");
  const activeApptDay = apptDay || today;
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [apptsLoading, setApptsLoading] = useState(false);
  const [apptsError, setApptsError] = useState("");
  const [apptStatusFilter, setApptStatusFilter] = useState("ALL");

  const [editingSaving, setEditingSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [scheduleSuccess, setScheduleSuccess] = useState("");

  const [activationBusy, setActivationBusy] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [bannerFeedback, setBannerFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const docReqRef = useRef(0);
  const apptReqRef = useRef(0);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace(`/login?returnTo=${encodeURIComponent(`/staff/doctors/${doctorId}`)}`);
      return;
    }
    if (user.role !== "STAFF") {
      router.replace("/");
    }
  }, [authLoading, user, router, doctorId]);

  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF") return;
    const reqId = ++docReqRef.current;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setLoadError("");
      try {
        const res = await fetch("/api/staff/doctors", {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (res.status === 401) {
          router.replace(`/login?returnTo=${encodeURIComponent(`/staff/doctors/${doctorId}`)}`);
          return;
        }
        if (res.status === 403) {
          router.replace("/");
          return;
        }
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? "Unable to load doctor record.");
        }
        const data = (await res.json()) as { doctors?: Doctor[] };
        if (reqId !== docReqRef.current) return;
        const match = (data.doctors ?? []).find((d) => d.id === doctorId) ?? null;
        if (!match) {
          setDoctor(null);
          setNotFound(true);
        } else {
          setDoctor(match);
          setNotFound(false);
        }
      } catch (err: unknown) {
        if (controller.signal.aborted || reqId !== docReqRef.current) return;
        setLoadError(err instanceof Error ? err.message : "Failed to load doctor details.");
      } finally {
        if (reqId === docReqRef.current) {
          setLoading(false);
        }
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mounted, authLoading, user, doctorId, reloadTick, router]);

  useEffect(() => {
    if (!mounted || authLoading || !user || user.role !== "STAFF" || !doctor || !activeApptDay) {
      return;
    }
    const reqId = ++apptReqRef.current;
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setApptsLoading(true);
      setApptsError("");
      try {
        const res = await fetch(`/api/staff/overview?day=${encodeURIComponent(activeApptDay)}`, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error ?? "Unable to load appointments.");
        }
        const data = (await res.json()) as StaffOverview;
        if (reqId !== apptReqRef.current) return;
        setAppointments((data.appointments ?? []).filter((a) => a.doctor.id === doctor.id));
      } catch (err: unknown) {
        if (controller.signal.aborted || reqId !== apptReqRef.current) return;
        setApptsError(
          err instanceof Error ? err.message : "Failed to load doctor appointments.",
        );
      } finally {
        if (reqId === apptReqRef.current) {
          setApptsLoading(false);
        }
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mounted, authLoading, user, doctor, activeApptDay]);

  const handleSaveProfile = async (values: {
    name: string;
    specialty: string;
    qualification: string;
    bio: string;
    avgConsultMinutes: number;
    isActive: boolean;
  }) => {
    if (!doctor || editingSaving) return;
    setEditingSaving(true);
    setEditError("");
    try {
      const payload = buildDoctorUpdatePayload(doctor, values);
      const result = await api<{ doctor: Doctor }>(
        `/api/staff/doctors/${encodeURIComponent(doctor.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      );
      setDoctor(result.doctor);
      setEditMode(false);
      setBannerFeedback({ type: "success", text: "Doctor profile updated." });
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : "Could not save doctor details.");
    } finally {
      setEditingSaving(false);
    }
  };

  const handleSaveSchedule = async (nextSchedules: Schedule[]) => {
    if (!doctor || scheduleSaving) return;
    setScheduleSaving(true);
    setScheduleError("");
    setScheduleSuccess("");
    try {
      const payload = buildDoctorUpdatePayload(doctor, { schedules: nextSchedules });
      const result = await api<{ doctor: Doctor }>(
        `/api/staff/doctors/${encodeURIComponent(doctor.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      );
      setDoctor(result.doctor);
      setScheduleSuccess("Consultation schedule saved.");
    } catch (err: unknown) {
      setScheduleError(
        err instanceof Error ? err.message : "Could not save consultation schedule.",
      );
    } finally {
      setScheduleSaving(false);
    }
  };

  const handleToggleActivation = async (nextActive: boolean) => {
    if (!doctor || activationBusy) return;
    setActivationBusy(true);
    setBannerFeedback(null);
    try {
      const payload = buildDoctorUpdatePayload(doctor, { isActive: nextActive });
      const result = await api<{ doctor: Doctor }>(
        `/api/staff/doctors/${encodeURIComponent(doctor.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
      );
      setDoctor(result.doctor);
      setDeactivateOpen(false);
      setBannerFeedback({
        type: "success",
        text: `${result.doctor.name} has been ${nextActive ? "activated" : "deactivated"}.`,
      });
    } catch (err: unknown) {
      setBannerFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Could not update doctor status.",
      });
      setDeactivateOpen(false);
    } finally {
      setActivationBusy(false);
    }
  };

  const filteredAppointments = useMemo(() => {
    if (apptStatusFilter === "ALL") return appointments;
    return appointments.filter((a) => a.status === apptStatusFilter);
  }, [appointments, apptStatusFilter]);

  const activeBookedTodayCount = useMemo(
    () =>
      appointments.filter(
        (a) => a.day === today && (a.status === "BOOKED" || a.status === "CHECKED_IN"),
      ).length,
    [appointments, today],
  );

  if (!mounted || authLoading || loading || !user || user.role !== "STAFF") {
    return (
      <section className={ddCx("dd-page")} aria-label="Doctor Details">
        <div className={ddCx("dd-container")}>
          <div className={ddCx("dd-header-card")} style={{ height: 112 }} />
          <div className={ddCx("dd-card")} style={{ height: 280 }} />
        </div>
      </section>
    );
  }

  if (loadError || notFound || !doctor) {
    return (
      <section className={ddCx("dd-page")} aria-label="Doctor Not Found">
        <div className={ddCx("dd-container")}>
          <div className={dlCx("dl-state-card")}>
            <div className={dlCx("dl-state-icon")} aria-hidden="true">
              <Icon name="user" size={28} />
            </div>
            <h1 className={dlCx("dl-state-title")}>
              {notFound ? "Doctor not found" : "Unable to load doctor"}
            </h1>
            <p className={dlCx("dl-state-desc")}>
              {notFound
                ? "This doctor does not belong to your clinic or may have an invalid identifier."
                : loadError || "A network or server error occurred."}
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              {!notFound ? (
                <button
                  type="button"
                  className={dlCx("dl-btn-primary")}
                  onClick={() => setReloadTick((n) => n + 1)}
                >
                  Retry
                </button>
              ) : null}
              <Link href="/staff/doctors" className={dlCx("dl-btn-secondary")}>
                Back to Doctors
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const isDocActive = doctor.isActive !== false;
  const availToday = todayDow >= 0 ? isDoctorScheduledToday(doctor, todayDow) : false;

  return (
    <section className={ddCx("dd-page")} aria-label={`Doctor profile: ${doctor.name}`}>
      <div className={ddCx("dd-container")}>
        <div className={ddCx("dd-breadcrumb-row")}>
          <nav className={ddCx("dd-breadcrumb")} aria-label="Breadcrumb">
            <Link href="/staff/doctors" className={ddCx("dd-link")}>
              Doctors
            </Link>
            <span aria-hidden="true">/</span>
            <span>{doctor.name}</span>
          </nav>

          <Link href="/staff/doctors" className={ddCx("dd-link")}>
            ← Back to Doctors
          </Link>
        </div>

        {bannerFeedback ? (
          <div
            className={
              bannerFeedback.type === "success"
                ? dlCx("dl-banner-success")
                : dlCx("dl-banner-error")
            }
            role={bannerFeedback.type === "error" ? "alert" : "status"}
          >
            <p>{bannerFeedback.text}</p>
            <button
              type="button"
              className={dlCx("dl-btn-small")}
              onClick={() => setBannerFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Doctor Header */}
        <header className={ddCx("dd-header-card")}>
          <div className={ddCx("dd-profile-main")}>
            <div className={ddCx("dd-avatar")} aria-hidden="true">
              {getUserInitials(doctor.name) || "DR"}
            </div>
            <div>
              <h1 className={ddCx("dd-title")}>{doctor.name}</h1>
              <p className={ddCx("dd-sub")}>
                {doctor.specialty}
                {doctor.qualification ? ` · ${doctor.qualification}` : ""}
              </p>
              <div className={ddCx("dd-badges")}>
                <span
                  className={`${dlCx("dl-badge")} ${
                    isDocActive ? dlCx("dl-badge-active") : dlCx("dl-badge-inactive")
                  }`}
                >
                  {isDocActive ? "Active Profile" : "Inactive Profile"}
                </span>
                {isDocActive ? (
                  <span
                    className={`${dlCx("dl-badge")} ${
                      availToday ? dlCx("dl-badge-active") : dlCx("dl-badge-warn")
                    }`}
                  >
                    {availToday ? "Scheduled Today" : "Off Schedule Today"}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className={ddCx("dd-header-actions")}>
            <button
              type="button"
              className={dlCx("dl-btn-secondary")}
              onClick={() => {
                setEditError("");
                setEditMode((v) => !v);
              }}
            >
              {editMode ? "View Profile" : "Edit Doctor"}
            </button>
            {isDocActive ? (
              <button
                type="button"
                className={dlCx("dl-btn-danger-small")}
                style={{ height: 44, minHeight: 44, padding: "0 18px", fontSize: 14 }}
                disabled={activationBusy}
                onClick={() => setDeactivateOpen(true)}
              >
                Deactivate Doctor
              </button>
            ) : (
              <button
                type="button"
                className={dlCx("dl-btn-primary")}
                disabled={activationBusy}
                onClick={() => void handleToggleActivation(true)}
              >
                {activationBusy ? "Activating…" : "Activate Doctor"}
              </button>
            )}
          </div>
        </header>

        {editMode ? (
          <div className={dfCx("df-wrap")} style={{ maxWidth: 880 }}>
            <DoctorProfileForm
              mode="edit"
              initialDoctor={doctor}
              submitting={editingSaving}
              submitError={editError}
              onSubmit={handleSaveProfile}
              onCancel={() => {
                setEditError("");
                setEditMode(false);
              }}
            />
          </div>
        ) : (
          <>
            <div className={ddCx("dd-tabs")} role="tablist" aria-label="Doctor management sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "overview"}
                className={`${ddCx("dd-tab")} ${
                  activeTab === "overview" ? ddCx("dd-tab-active") : ""
                }`}
                onClick={() => setActiveTab("overview")}
              >
                Overview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "schedule"}
                className={`${ddCx("dd-tab")} ${
                  activeTab === "schedule" ? ddCx("dd-tab-active") : ""
                }`}
                onClick={() => setActiveTab("schedule")}
              >
                Schedule
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "appointments"}
                className={`${ddCx("dd-tab")} ${
                  activeTab === "appointments" ? ddCx("dd-tab-active") : ""
                }`}
                onClick={() => setActiveTab("appointments")}
              >
                Appointments
              </button>
            </div>

            {activeTab === "overview" ? (
              <div className={ddCx("dd-overview-grid")}>
                <section className={ddCx("dd-card")} aria-label="Professional Information">
                  <h2 className={ddCx("dd-section-title")}>Professional Information</h2>
                  <dl className={ddCx("dd-info-list")}>
                    <div className={ddCx("dd-info-item")}>
                      <dt className={ddCx("dd-info-label")}>Full Name</dt>
                      <dd className={ddCx("dd-info-val")}>{doctor.name}</dd>
                    </div>
                    <div className={ddCx("dd-info-item")}>
                      <dt className={ddCx("dd-info-label")}>Specialization</dt>
                      <dd className={ddCx("dd-info-val")}>{doctor.specialty}</dd>
                    </div>
                    <div className={`${ddCx("dd-info-item")} ${ddCx("dd-info-full")}`}>
                      <dt className={ddCx("dd-info-label")}>Qualification</dt>
                      <dd className={ddCx("dd-info-val")}>
                        {doctor.qualification || "Not specified"}
                      </dd>
                    </div>
                    <div className={`${ddCx("dd-info-item")} ${ddCx("dd-info-full")}`}>
                      <dt className={ddCx("dd-info-label")}>Clinical Bio</dt>
                      <dd className={ddCx("dd-info-val")}>
                        {doctor.bio || "No clinical bio added yet."}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className={ddCx("dd-card")} aria-label="Consultation & Availability">
                  <h2 className={ddCx("dd-section-title")}>Consultation &amp; Availability</h2>
                  <dl className={ddCx("dd-info-list")}>
                    <div className={ddCx("dd-info-item")}>
                      <dt className={ddCx("dd-info-label")}>Profile Status</dt>
                      <dd className={ddCx("dd-info-val")}>
                        {isDocActive ? "Active (visible to patients)" : "Inactive (hidden)"}
                      </dd>
                    </div>
                    <div className={ddCx("dd-info-item")}>
                      <dt className={ddCx("dd-info-label")}>Default Consult Duration</dt>
                      <dd className={ddCx("dd-info-val")}>{doctor.avgConsultMinutes} minutes</dd>
                    </div>
                    <div className={`${ddCx("dd-info-item")} ${ddCx("dd-info-full")}`}>
                      <dt className={ddCx("dd-info-label")}>Weekly Consultation Hours</dt>
                      <dd className={ddCx("dd-info-val")}>
                        {summarizeDoctorSchedule(doctor.schedules)}
                      </dd>
                    </div>
                    <div className={`${ddCx("dd-info-item")} ${ddCx("dd-info-full")}`}>
                      <dt className={ddCx("dd-info-label")}>Availability Exceptions</dt>
                      <dd className={ddCx("dd-info-val")} style={{ color: "#64748b" }}>
                        Date-specific temporary leave or holiday overrides are not supported by the
                        current schedule API. Toggle profile activation or edit weekly hours under
                        the Schedule tab.
                      </dd>
                    </div>
                  </dl>
                  <div style={{ marginTop: 20 }}>
                    <button
                      type="button"
                      className={dlCx("dl-btn-secondary")}
                      onClick={() => setActiveTab("schedule")}
                    >
                      Manage Consultation Schedule
                    </button>
                  </div>
                </section>
              </div>
            ) : null}

            {activeTab === "schedule" ? (
              <DoctorScheduleEditor
                key={doctor.id + "-" + (doctor.schedules ?? []).length}
                initialSchedules={doctor.schedules}
                defaultSlotMinutes={doctor.avgConsultMinutes}
                hasActiveAppointmentsToday={activeBookedTodayCount > 0}
                saving={scheduleSaving}
                saveError={scheduleError}
                saveSuccess={scheduleSuccess}
                onSave={handleSaveSchedule}
              />
            ) : null}

            {activeTab === "appointments" ? (
              <section className={ddCx("dd-card")} aria-label="Doctor Appointments">
                <div className={dlCx("dl-card-head")}>
                  <div>
                    <h2 className={ddCx("dd-section-title")} style={{ marginBottom: 4 }}>
                      Doctor Appointments ({filteredAppointments.length})
                    </h2>
                    <p style={{ margin: 0, fontSize: 14, color: "#475569" }}>
                      Scheduled clinic appointments assigned to {doctor.name} for the selected day.
                    </p>
                  </div>

                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <input
                      type="date"
                      aria-label="Filter appointments by date"
                      className={dlCx("dl-input")}
                      style={{ width: 170 }}
                      value={activeApptDay}
                      onChange={(e) => setApptDay(e.target.value || today)}
                    />
                    <select
                      aria-label="Filter appointments by status"
                      className={dlCx("dl-select")}
                      style={{ width: 170 }}
                      value={apptStatusFilter}
                      onChange={(e) => setApptStatusFilter(e.target.value)}
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="BOOKED">Booked</option>
                      <option value="CHECKED_IN">Checked In</option>
                      <option value="COMPLETED">Completed</option>
                      <option value="CANCELLED">Cancelled</option>
                      <option value="NO_SHOW">No-show</option>
                    </select>
                  </div>
                </div>

                {apptsLoading ? (
                  <p style={{ fontSize: 14, color: "#64748b" }}>Loading appointments…</p>
                ) : apptsError ? (
                  <div className={dlCx("dl-banner-error")} role="alert">
                    <p>{apptsError}</p>
                  </div>
                ) : filteredAppointments.length === 0 ? (
                  <div className={sdCx("sd-empty-box")}>
                    <h3 className={sdCx("sd-empty-title")}>
                      No appointments found for this date
                    </h3>
                    <p className={sdCx("sd-empty-desc")}>
                      Try another date or status filter to inspect other scheduled consultations.
                    </p>
                  </div>
                ) : (
                  <div className={dlCx("dl-table-wrap")}>
                    <table className={dlCx("dl-table")}>
                      <thead>
                        <tr>
                          <th scope="col">Time</th>
                          <th scope="col">Patient</th>
                          <th scope="col">Status</th>
                          <th scope="col">Queue Token</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAppointments.map((appt) => {
                          const meta = getAppointmentStatusMeta(appt.status);
                          const token = appt.queueEntries?.[0]?.tokenCode;
                          return (
                            <tr key={appt.id}>
                              <td>{formatTime(appt.dateTime)}</td>
                              <td>{appt.patient?.name ?? "Patient"}</td>
                              <td>
                                <span className={`${sdCx("sd-badge")} ${sdCx(meta.badgeClass)}`}>
                                  {meta.label}
                                </span>
                              </td>
                              <td>{token || "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : null}
          </>
        )}

        {deactivateOpen ? (
          <StaffConfirmModal
            title="Deactivate this doctor?"
            description={
              activeBookedTodayCount > 0
                ? `Review the impact on future appointment availability before continuing. ${doctor.name} currently has ${activeBookedTodayCount} active appointment(s) today; existing appointments will not be cancelled automatically, but new slots will be disabled.`
                : `Review the impact on future appointment availability before continuing. Deactivating ${doctor.name} removes them from future patient appointment booking and walk-in queues.`
            }
            confirmLabel="Deactivate Doctor"
            busy={activationBusy}
            onConfirm={() => void handleToggleActivation(false)}
            onClose={() => setDeactivateOpen(false)}
          />
        ) : null}
      </div>
    </section>
  );
}
