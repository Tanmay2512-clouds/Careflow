"use client";

import { useMemo, useState } from "react";
import { Appointment, formatDay, formatTime, todayKey } from "@/lib/careflow-client";
import { AppointmentDetailsModal, formatAppointmentRef, getAppointmentStatusMeta, sdCx } from "@/components/staff-shared";
import { makeCssHelper } from "@/components/doctor-portal/doctor-types";
import styles from "@/components/doctor-appointments.module.css";

const draCx = makeCssHelper(styles as Record<string, string>);
type ApptSection = "today" | "upcoming" | "past";

export function DoctorPortalAppointments({
  appointments,
  loading,
  error,
  onRetry,
}: {
  appointments: Appointment[];
  loading: boolean;
  error: string;
  onRetry: () => Promise<void> | void;
}) {
  const today = todayKey();
  const [section, setSection] = useState<ApptSection>("today");
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [detailAppointment, setDetailAppointment] = useState<Appointment | null>(null);

  const filtered = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return appointments.filter((appt) => {
      if (section === "today" && appt.day !== today) return false;
      if (section === "upcoming" && (appt.day <= today || !["BOOKED", "CHECKED_IN"].includes(appt.status))) {
        return false;
      }
      if (section === "past" && ["BOOKED", "CHECKED_IN"].includes(appt.status) && appt.day >= today) {
        return false;
      }
      if (dateFilter && appt.day !== dateFilter) return false;
      if (statusFilter !== "ALL" && appt.status !== statusFilter) return false;
      if (term) {
        const patientName = (appt.patient?.name ?? "").toLowerCase();
        const ref = formatAppointmentRef(appt.id).toLowerCase();
        if (!patientName.includes(term) && !ref.includes(term)) return false;
      }
      return true;
    });
  }, [appointments, section, today, dateFilter, statusFilter, searchQuery]);

  return (
    <section className={draCx("dra-page")} aria-label="My Appointments">
      <div className={draCx("dra-container")}>
        <header className={draCx("dra-header")}>
          <div>
            <h1 className={draCx("dra-title")}>My Appointments</h1>
            <p className={draCx("dra-subtitle")}>
              View and manage your assigned patient appointments.
            </p>
          </div>
        </header>

        <div className={draCx("dra-tabs")} role="tablist" aria-label="Appointment views">
          {(
            [
              { id: "today", label: "Today" },
              { id: "upcoming", label: "Upcoming" },
              { id: "past", label: "Past Appointments" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={section === item.id}
              className={`${draCx("dra-tab")} ${
                section === item.id ? draCx("dra-tab-active") : ""
              }`}
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <section className={draCx("dra-filter-card")} aria-label="Filter appointments">
          <div className={draCx("dra-filter-grid")}>
            <label className={draCx("dra-field")}>
              <span className={draCx("dra-label")}>Date</span>
              <input
                type="date"
                className={draCx("dra-input")}
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
            </label>
            <label className={draCx("dra-field")}>
              <span className={draCx("dra-label")}>Status</span>
              <select
                className={draCx("dra-select")}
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
            <label className={draCx("dra-field")}>
              <span className={draCx("dra-label")}>Patient Search</span>
              <input
                type="search"
                className={draCx("dra-input")}
                placeholder="Patient name or CF- ref"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className={draCx("dra-card")} aria-label="Assigned appointments table">
          {loading ? (
            <p style={{ fontSize: 14, color: "#64748b" }}>Loading appointments…</p>
          ) : error ? (
            <div role="alert">
              <p style={{ margin: "0 0 12px", color: "#b91c1c" }}>{error}</p>
              <button type="button" className={sdCx("sd-btn-small")} onClick={() => void onRetry()}>
                Retry
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className={sdCx("sd-empty-box")}>
              <h2 className={sdCx("sd-empty-title")}>No appointments scheduled.</h2>
              <p className={sdCx("sd-empty-desc")}>
                No assigned consultations match the selected view and filters.
              </p>
            </div>
          ) : (
            <div className={draCx("dra-table-wrap")}>
              <table className={draCx("dra-table")}>
                <thead>
                  <tr>
                    <th scope="col">Appointment Date</th>
                    <th scope="col">Appointment Time</th>
                    <th scope="col">Patient Name</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((appt) => {
                    const meta = getAppointmentStatusMeta(appt.status);
                    return (
                      <tr key={appt.id}>
                        <td>{formatDay(appt.day)}</td>
                        <td>{formatTime(appt.dateTime)}</td>
                        <td>{appt.patient?.name ?? "Patient"}</td>
                        <td>{formatAppointmentRef(appt.id)}</td>
                        <td>
                          <span className={`${sdCx("sd-badge")} ${sdCx(meta.badgeClass)}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={sdCx("sd-btn-small")}
                            onClick={() => setDetailAppointment(appt)}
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

        {detailAppointment ? (
          <AppointmentDetailsModal
            appointment={detailAppointment}
            onClose={() => setDetailAppointment(null)}
          />
        ) : null}
      </div>
    </section>
  );
}
