"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { api, Appointment, Doctor, QueueEntry } from "@/lib/careflow-client";
import { Icon, Modal } from "@/components/careflow-ui";
import styles from "@/components/staff-dashboard.module.css";

export function sdCx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export function getAppointmentStatusMeta(status: string): { label: string; badgeClass: string } {
  switch (status) {
    case "BOOKED":
      return { label: "Booked", badgeClass: "sd-badge-booked" };
    case "CHECKED_IN":
      return { label: "Checked In", badgeClass: "sd-badge-waiting" };
    case "COMPLETED":
      return { label: "Completed", badgeClass: "sd-badge-success" };
    case "CANCELLED":
      return { label: "Cancelled", badgeClass: "sd-badge-error" };
    case "NO_SHOW":
      return { label: "No-show", badgeClass: "sd-badge-muted" };
    default:
      return { label: status.toLowerCase().replaceAll("_", " "), badgeClass: "sd-badge-muted" };
  }
}

export function getQueueStatusMeta(status: string): { label: string; badgeClass: string } {
  switch (status) {
    case "WAITING":
      return { label: "Waiting", badgeClass: "sd-badge-waiting" };
    case "IN_CONSULTATION":
      return { label: "In Consultation", badgeClass: "sd-badge-success" };
    case "COMPLETED":
      return { label: "Completed", badgeClass: "sd-badge-booked" };
    case "CANCELLED":
      return { label: "Cancelled", badgeClass: "sd-badge-error" };
    case "NO_SHOW":
      return { label: "No-show", badgeClass: "sd-badge-muted" };
    default:
      return { label: status.toLowerCase().replaceAll("_", " "), badgeClass: "sd-badge-muted" };
  }
}

export function formatAppointmentRef(id: string): string {
  return id.length > 8 ? `CF-${id.slice(-8).toUpperCase()}` : `CF-${id.toUpperCase()}`;
}

export function formatStaffLocalDate(dayKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return dayKey;
  return new Date(`${dayKey}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function StaffConfirmModal({
  title,
  description,
  confirmLabel,
  confirmTone = "danger",
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  confirmTone?: "danger" | "primary";
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p style={{ margin: "0 0 20px", fontSize: 15, lineHeight: 1.55, color: "#475569" }}>
        {description}
      </p>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          className={sdCx("sd-btn-secondary")}
          disabled={busy}
          onClick={onClose}
        >
          Keep As Is
        </button>
        <button
          type="button"
          className={
            confirmTone === "danger" ? sdCx("sd-btn-danger-small") : sdCx("sd-btn-primary")
          }
          style={
            confirmTone === "danger"
              ? { height: 44, minHeight: 44, padding: "0 18px", fontSize: 14 }
              : undefined
          }
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? "Processing…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function StaffWalkInModal({
  doctors,
  onClose,
  onSuccess,
  showQueueLink = true,
}: {
  doctors: Doctor[];
  onClose: () => void;
  onSuccess: (entry: QueueEntry) => void;
  showQueueLink?: boolean;
}) {
  const activeDoctors = doctors.filter((d) => d.isActive !== false);
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [doctorId, setDoctorId] = useState(() => activeDoctors[0]?.id ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [createdEntry, setCreatedEntry] = useState<QueueEntry | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const trimmedName = patientName.trim();
    const trimmedPhone = patientPhone.trim();

    if (trimmedName.length < 2) {
      setFormError("Enter the patient's full name (at least 2 characters).");
      return;
    }
    if (trimmedPhone && (trimmedPhone.length < 6 || trimmedPhone.length > 20)) {
      setFormError("Enter a valid phone number between 6 and 20 characters, or leave blank.");
      return;
    }
    if (!doctorId) {
      setFormError("Select an active clinic doctor.");
      return;
    }

    setFormError("");
    setSubmitting(true);
    try {
      const result = await api<{ entry: QueueEntry }>("/api/queue", {
        method: "POST",
        body: JSON.stringify({
          doctorId,
          patientName: trimmedName,
          patientPhone: trimmedPhone || "",
        }),
      });
      setCreatedEntry(result.entry);
      onSuccess(result.entry);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Could not register the walk-in patient right now.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (createdEntry) {
    return (
      <Modal title="Walk-in Registered" onClose={onClose}>
        <div style={{ textAlign: "center", padding: "8px 0 4px" }}>
          <p style={{ margin: "0 0 6px", fontSize: 14, color: "#64748b" }}>Assigned Token</p>
          <p
            style={{
              margin: "0 0 14px",
              fontSize: 44,
              fontWeight: 600,
              color: "#0f766e",
              lineHeight: 1.1,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {createdEntry.tokenCode}
          </p>
          <p style={{ margin: "0 0 20px", fontSize: 15, color: "#475569" }}>
            <strong>{createdEntry.patientName}</strong> has been added to the queue for{" "}
            <strong>{createdEntry.doctorName}</strong>.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            {showQueueLink ? (
              <Link href="/staff/queue" className={sdCx("sd-btn-secondary")} onClick={onClose}>
                Open Queue Management
              </Link>
            ) : null}
            <button
              type="button"
              className={sdCx("sd-btn-primary")}
              style={showQueueLink ? { flex: "1 1 140px" } : { width: "100%" }}
              onClick={onClose}
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Register Walk-in"
      onClose={() => {
        if (!submitting) onClose();
      }}
    >
      <p className="modal-intro">Add a walk-in patient to today&apos;s clinic queue.</p>
      {activeDoctors.length === 0 ? (
        <div className={sdCx("sd-empty-box")}>
          <p className={sdCx("sd-empty-title")}>No active doctors</p>
          <p className={sdCx("sd-empty-desc")}>
            Add or activate a clinic doctor before registering walk-in patients.
          </p>
          <div style={{ marginTop: 14 }}>
            <Link href="/staff/doctors/new" className={sdCx("sd-btn-primary")} onClick={onClose}>
              Add Doctor
            </Link>
          </div>
        </div>
      ) : (
        <form className="form-stack" onSubmit={(e) => void handleSubmit(e)}>
          <label className="form-field">
            <span>Patient Name</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={patientName}
              disabled={submitting}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="Patient full name"
            />
          </label>
          <label className="form-field">
            <span>
              Patient Phone <small>(optional)</small>
            </span>
            <input
              type="tel"
              value={patientPhone}
              disabled={submitting}
              onChange={(e) => setPatientPhone(e.target.value)}
              placeholder="Contact phone number"
            />
          </label>
          <label className="form-field">
            <span>Doctor</span>
            <select
              required
              value={doctorId}
              disabled={submitting}
              onChange={(e) => setDoctorId(e.target.value)}
            >
              {activeDoctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.name} · {doc.specialty}
                </option>
              ))}
            </select>
          </label>

          {formError ? (
            <p className="inline-error" role="alert">
              {formError}
            </p>
          ) : null}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
            <button
              type="button"
              className={sdCx("sd-btn-secondary")}
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className={sdCx("sd-btn-primary")} disabled={submitting}>
              <span>{submitting ? "Registering…" : "Issue Token"}</span>
              <Icon name="arrow" size={16} />
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function AppointmentDetailsModal({
  appointment,
  onClose,
}: {
  appointment: Appointment;
  onClose: () => void;
}) {
  const meta = getAppointmentStatusMeta(appointment.status);
  const queueEntry = appointment.queueEntries?.[0];
  return (
    <Modal title="Appointment Details" onClose={onClose}>
      <dl
        style={{
          margin: "0 0 20px",
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: "12px 16px",
        }}
      >
        <div>
          <dt style={{ fontSize: 13, color: "#64748b" }}>Reference</dt>
          <dd style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 600 }}>
            {formatAppointmentRef(appointment.id)}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: 13, color: "#64748b" }}>Status</dt>
          <dd style={{ margin: "2px 0 0" }}>
            <span className={`${sdCx("sd-badge")} ${sdCx(meta.badgeClass)}`}>{meta.label}</span>
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: 13, color: "#64748b" }}>Patient</dt>
          <dd style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 500 }}>
            {appointment.patient?.name ?? "Patient"}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: 13, color: "#64748b" }}>Phone</dt>
          <dd style={{ margin: "2px 0 0", fontSize: 14 }}>
            {appointment.patient?.phone || "Not provided"}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: 13, color: "#64748b" }}>Doctor</dt>
          <dd style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 500 }}>
            {appointment.doctor.name}
          </dd>
        </div>
        <div>
          <dt style={{ fontSize: 13, color: "#64748b" }}>Time</dt>
          <dd style={{ margin: "2px 0 0", fontSize: 14 }}>
            {new Date(appointment.dateTime).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
            })}
          </dd>
        </div>
        {queueEntry ? (
          <div>
            <dt style={{ fontSize: 13, color: "#64748b" }}>Queue Token</dt>
            <dd style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 600, color: "#0f766e" }}>
              {queueEntry.tokenCode}
            </dd>
          </div>
        ) : null}
        {appointment.reason ? (
          <div style={{ gridColumn: "1 / -1" }}>
            <dt style={{ fontSize: 13, color: "#64748b" }}>Reason for Visit</dt>
            <dd style={{ margin: "2px 0 0", fontSize: 14, color: "#0f172a" }}>
              {appointment.reason}
            </dd>
          </div>
        ) : null}
      </dl>
      {appointment.status === "CHECKED_IN" ? (
        <p style={{ margin: "0 0 16px", fontSize: 13, color: "#475569" }}>
          This patient is in today&apos;s active queue. Start, complete, or mark no-show from Queue
          Management.
        </p>
      ) : null}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
        {appointment.status === "CHECKED_IN" ? (
          <Link href="/staff/queue" className={sdCx("sd-btn-primary")} onClick={onClose}>
            Manage in Queue
          </Link>
        ) : null}
        <button type="button" className={sdCx("sd-btn-secondary")} onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
