"use client";

import { useEffect, useState } from "react";
import { api, Clinic, todayKey, User } from "@/lib/careflow-client";

export type IconName =
  | "heart"
  | "search"
  | "pin"
  | "clock"
  | "arrow"
  | "close"
  | "calendar"
  | "user"
  | "check"
  | "plus"
  | "logout"
  | "menu"
  | "phone"
  | "spark"
  | "chevron"
  | "filter"
  | "clinic"
  | "settings";

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    heart: <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 11h18" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    phone: <><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 2.8a2 2 0 0 1-.6 1.9L7.7 9.7a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.9-.6l2.8.5a2 2 0 0 1 1.7 2.6Z" /></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 14 1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5Z" /></>,
    chevron: <><path d="m6 9 6 6 6-6" /></>,
    filter: <><path d="M4 6h16M7 12h10M10 18h4" /></>,
    clinic: <><path d="M3 21h18" /><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16" /><path d="M12 7v4" /><path d="M10 9h4" /><path d="M9 21v-4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.79 1 1.44 1.07H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={className ? `brand-wordmark ${className}` : "brand-wordmark"}>
      <span className="brand-wordmark-care">Care</span>
      <span className="brand-wordmark-flow">Flow</span>
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ACTIVE: "status-active",
    WAITING: "status-waiting",
    IN_CONSULTATION: "status-active",
    COMPLETED: "status-complete",
    BOOKED: "status-booked",
    CHECKED_IN: "status-active",
    CANCELLED: "status-muted",
    NO_SHOW: "status-muted",
  };
  const label = status === "ACTIVE" ? "Active" : status.toLowerCase().replaceAll("_", " ");
  return <span className={`status-pill ${styles[status] ?? "status-muted"}`}>{label}</span>;
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={`modal-card${wide ? " modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading">
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function ClinicModal({
  clinic,
  user,
  busy,
  onClose,
  onQueue,
  onBook,
}: {
  clinic: Clinic;
  user: User | null;
  busy: boolean;
  onClose: () => void;
  onQueue: (doctorId: string) => void;
  onBook: (doctorId: string, date: string, time: string, reason: string) => Promise<void>;
}) {
  const doctors = clinic.doctors ?? [];
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? "");
  const [date, setDate] = useState(todayKey());
  const [availability, setAvailability] = useState<{
    key: string;
    slots: { time: string; available: boolean }[];
    error?: string;
  } | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<{ key: string; time: string } | null>(null);
  const [reason, setReason] = useState("");
  const requestKey = `${doctorId}:${date}`;
  const loading = Boolean(doctorId) && user?.role !== "STAFF" && availability?.key !== requestKey;
  const slots = availability?.key === requestKey ? availability.slots : [];
  const localError = availability?.key === requestKey ? availability.error : undefined;
  const selectedTime = selectedSlot?.key === requestKey ? selectedSlot.time : "";

  useEffect(() => {
    if (!doctorId || user?.role === "STAFF") return;
    let active = true;
    api<{ slots: { time: string; available: boolean }[] }>(`/api/doctors/${doctorId}/availability?day=${date}`)
      .then((result) => {
        if (active) setAvailability({ key: `${doctorId}:${date}`, slots: result.slots });
      })
      .catch((reasonError) => {
        if (active) {
          setAvailability({
            key: `${doctorId}:${date}`,
            slots: [],
            error: reasonError instanceof Error ? reasonError.message : "Could not load availability.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [doctorId, date, user?.role]);

  const selectedDoctor = doctors.find((doctor) => doctor.id === doctorId);
  return (
    <Modal title={clinic.name} onClose={onClose} wide>
      <div className="clinic-detail">
        <p className="clinic-detail-location">
          <Icon name="pin" size={15} />
          {clinic.address}, {clinic.city}
          <span>·</span>
          <Icon name="clock" size={15} />
          {clinic.openingTime}–{clinic.closingTime}
        </p>
        {clinic.description && <p className="clinic-detail-description">{clinic.description}</p>}
        <div className="specialty-list">
          {clinic.specialties.map((specialty) => (
            <span className="specialty-tag" key={specialty}>
              {specialty}
            </span>
          ))}
        </div>
        <div className="detail-queue-note">
          <span className="queue-progress-dot" />
          {clinic.today?.waiting ?? clinic.waitingCount ?? 0} patients waiting · {clinic.today?.inConsultation ?? 0} in consultation today
        </div>
      </div>

      <div className="doctor-booking-list">
        {doctors.length ? (
          doctors.map((doctor) => (
            <button
              type="button"
              className={`doctor-select-card${doctor.id === doctorId ? " doctor-selected" : ""}`}
              key={doctor.id}
              onClick={() => setDoctorId(doctor.id)}
            >
              <span className="doctor-select-avatar">
                {doctor.name.replace(/^Dr\.\s*/i, "").split(" ").map((word) => word[0]).slice(0, 2).join("")}
              </span>
              <span className="doctor-select-main">
                <strong>{doctor.name}</strong>
                <span>
                  {doctor.specialty}
                  {doctor.qualification ? ` · ${doctor.qualification}` : ""}
                </span>
              </span>
              <span className="doctor-select-duration">
                <Icon name="clock" size={14} />
                {doctor.avgConsultMinutes} min
              </span>
              <span className="radio-dot" />
            </button>
          ))
        ) : (
          <div className="empty-state compact-empty">
            <p>No doctors are listed at this clinic yet.</p>
          </div>
        )}
      </div>

      {selectedDoctor && user?.role !== "STAFF" && (
        <div className="booking-panel">
          <div className="booking-panel-heading">
            <div>
              <h3>Book an appointment</h3>
              <p>Choose a day and an available time.</p>
            </div>
            <label className="form-field booking-date">
              <span>Date</span>
              <input type="date" value={date} min={todayKey()} onChange={(event) => setDate(event.target.value)} />
            </label>
          </div>
          {localError && <p className="inline-error">{localError}</p>}
          {loading ? (
            <div className="slots-loading">
              <span className="spinner" /> Checking times…
            </div>
          ) : slots.filter((slot) => slot.available).length ? (
            <div className="time-slots">
              {slots
                .filter((slot) => slot.available)
                .map((slot) => (
                  <button
                    type="button"
                    className={selectedTime === slot.time ? "time-slot time-slot-selected" : "time-slot"}
                    key={slot.time}
                    onClick={() => setSelectedSlot({ key: requestKey, time: slot.time })}
                  >
                    {new Date(`2000-01-01T${slot.time}:00`).toLocaleTimeString(undefined, {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </button>
                ))}
            </div>
          ) : (
            <p className="no-slots">
              {localError ? "Availability could not be loaded." : "No open times for this day. Try another date or join the walk-in queue."}
            </p>
          )}
          <label className="form-field reason-field">
            <span>
              Reason for visit <small>(optional)</small>
            </span>
            <input
              value={reason}
              maxLength={300}
              onChange={(event) => setReason(event.target.value)}
              placeholder="What would you like help with?"
            />
          </label>
          <button
            type="button"
            className="button button-primary button-full"
            disabled={!selectedTime || busy}
            onClick={() => void onBook(doctorId, date, selectedTime, reason)}
          >
            {busy ? "Booking…" : "Book this appointment"} <Icon name="arrow" size={16} />
          </button>
          <div className="booking-or">
            <span />or<span />
          </div>
          <button
            type="button"
            className="button button-outline button-full"
            disabled={busy}
            onClick={() => onQueue(doctorId)}
          >
            <Icon name="clock" size={17} /> Join today’s walk-in queue
          </button>
          {!user && <p className="login-prompt">Sign in is required to book or join the queue.</p>}
        </div>
      )}
    </Modal>
  );
}
