"use client";

import { FormEvent, useState } from "react";
import { Doctor, Schedule } from "@/lib/careflow-client";
import { DAY_LABELS } from "@/lib/format";
import styles from "@/components/doctors.module.css";
import formStyles from "@/components/doctor-form.module.css";

export function dlCx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export function dfCx(name: string): string {
  const mapped = (formStyles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export function isDoctorScheduledToday(doctor: Doctor, todayDayOfWeek = new Date().getDay()): boolean {
  if (doctor.isActive === false) return false;
  return (doctor.schedules ?? []).some(
    (s) => s.isActive !== false && s.dayOfWeek === todayDayOfWeek,
  );
}

export function summarizeDoctorSchedule(schedules?: Schedule[]): string {
  const active = (schedules ?? []).filter((s) => s.isActive !== false);
  if (active.length === 0) return "No schedule configured";

  const uniqueDays = Array.from(new Set(active.map((s) => s.dayOfWeek))).sort((a, b) => {
    const order = (d: number) => (d === 0 ? 7 : d);
    return order(a) - order(b);
  });
  const dayNames = uniqueDays.map((d) => DAY_LABELS[d] ?? "").filter(Boolean);
  return `${dayNames.join(", ")} (${active.length} ${active.length === 1 ? "session" : "sessions"})`;
}

export function buildDoctorUpdatePayload(
  doctor: Doctor,
  overrides: Partial<{
    name: string;
    specialty: string;
    qualification: string;
    bio: string;
    avgConsultMinutes: number;
    isActive: boolean;
    schedules: Schedule[];
  }>,
) {
  const rawSchedules = overrides.schedules ?? doctor.schedules ?? [];
  return {
    name: (overrides.name ?? doctor.name).trim(),
    specialty: (overrides.specialty ?? doctor.specialty).trim(),
    qualification: (overrides.qualification ?? doctor.qualification ?? "").trim() || undefined,
    bio: (overrides.bio ?? doctor.bio ?? "").trim() || undefined,
    avgConsultMinutes: overrides.avgConsultMinutes ?? doctor.avgConsultMinutes ?? 10,
    isActive: overrides.isActive ?? doctor.isActive !== false,
    schedules: rawSchedules.map((s) => ({
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      slotMinutes: s.slotMinutes,
      isActive: s.isActive !== false,
    })),
  };
}

export function DoctorProfileForm({
  mode,
  initialDoctor,
  submitting,
  submitError,
  onSubmit,
  onCancel,
}: {
  mode: "create" | "edit";
  initialDoctor?: Doctor;
  submitting: boolean;
  submitError: string;
  onSubmit: (values: {
    name: string;
    specialty: string;
    qualification: string;
    bio: string;
    avgConsultMinutes: number;
    isActive: boolean;
  }) => Promise<void> | void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialDoctor?.name ?? "");
  const [specialty, setSpecialty] = useState(initialDoctor?.specialty ?? "");
  const [qualification, setQualification] = useState(initialDoctor?.qualification ?? "");
  const [bio, setBio] = useState(initialDoctor?.bio ?? "");
  const [avgConsultMinutes, setAvgConsultMinutes] = useState(
    String(initialDoctor?.avgConsultMinutes ?? 15),
  );
  const [isActive, setIsActive] = useState(
    initialDoctor ? initialDoctor.isActive !== false : true,
  );
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    specialty?: string;
    qualification?: string;
    bio?: string;
    avgConsultMinutes?: string;
  }>({});

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const errors: typeof fieldErrors = {};
    const trimmedName = name.trim();
    const trimmedSpec = specialty.trim();
    const trimmedQual = qualification.trim();
    const trimmedBio = bio.trim();
    const mins = Number(avgConsultMinutes);

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      errors.name = "Enter a full name between 2 and 80 characters.";
    }
    if (trimmedSpec.length < 2 || trimmedSpec.length > 80) {
      errors.specialty = "Enter a specialization between 2 and 80 characters.";
    }
    if (trimmedQual.length > 120) {
      errors.qualification = "Qualification must be 120 characters or fewer.";
    }
    if (trimmedBio.length > 500) {
      errors.bio = "Bio must be 500 characters or fewer.";
    }
    if (!Number.isInteger(mins) || mins < 5 || mins > 120) {
      errors.avgConsultMinutes = "Enter an integer consultation duration between 5 and 120 minutes.";
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    await onSubmit({
      name: trimmedName,
      specialty: trimmedSpec,
      qualification: trimmedQual,
      bio: trimmedBio,
      avgConsultMinutes: mins,
      isActive,
    });
  };

  return (
    <form className={dfCx("df-form")} onSubmit={(e) => void handleSubmit(e)} noValidate>
      <div className={dfCx("df-card")}>
        <h2 className={dfCx("df-section-title")}>Basic Information</h2>
        <p className={dfCx("df-section-desc")}>
          Core clinical profile shown to clinic staff and patients.
        </p>

        <div className={dfCx("df-grid")}>
          <label className={dfCx("df-field")}>
            <span className={dfCx("df-label")}>
              Full Name <span className={dfCx("df-required")}>*</span>
            </span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              className={dfCx("df-input")}
              value={name}
              disabled={submitting}
              onChange={(e) => setName(e.target.value)}
              placeholder="Dr. Asha Mehta"
            />
            {fieldErrors.name ? (
              <p className={dfCx("df-field-error")} role="alert">
                {fieldErrors.name}
              </p>
            ) : null}
          </label>

          <label className={dfCx("df-field")}>
            <span className={dfCx("df-label")}>
              Specialization <span className={dfCx("df-required")}>*</span>
            </span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              className={dfCx("df-input")}
              value={specialty}
              disabled={submitting}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="Cardiology"
            />
            {fieldErrors.specialty ? (
              <p className={dfCx("df-field-error")} role="alert">
                {fieldErrors.specialty}
              </p>
            ) : null}
          </label>

          <label className={`${dfCx("df-field")} ${dfCx("df-field-full")}`}>
            <span className={dfCx("df-label")}>Qualification (optional)</span>
            <input
              type="text"
              maxLength={120}
              className={dfCx("df-input")}
              value={qualification}
              disabled={submitting}
              onChange={(e) => setQualification(e.target.value)}
              placeholder="MBBS, MD"
            />
            {fieldErrors.qualification ? (
              <p className={dfCx("df-field-error")} role="alert">
                {fieldErrors.qualification}
              </p>
            ) : null}
          </label>

          <label className={`${dfCx("df-field")} ${dfCx("df-field-full")}`}>
            <span className={dfCx("df-label")}>Clinical Bio (optional)</span>
            <textarea
              maxLength={500}
              className={dfCx("df-textarea")}
              value={bio}
              disabled={submitting}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Brief overview of clinical focus and patient care approach."
            />
            {fieldErrors.bio ? (
              <p className={dfCx("df-field-error")} role="alert">
                {fieldErrors.bio}
              </p>
            ) : null}
          </label>
        </div>
      </div>

      <div className={dfCx("df-card")}>
        <h2 className={dfCx("df-section-title")}>Consultation Information</h2>
        <p className={dfCx("df-section-desc")}>
          Default visit duration and patient discovery visibility settings.
        </p>

        <div className={dfCx("df-grid")}>
          <label className={dfCx("df-field")}>
            <span className={dfCx("df-label")}>
              Appointment Duration (minutes) <span className={dfCx("df-required")}>*</span>
            </span>
            <input
              type="number"
              required
              min={5}
              max={120}
              step={1}
              className={dfCx("df-input")}
              value={avgConsultMinutes}
              disabled={submitting}
              onChange={(e) => setAvgConsultMinutes(e.target.value)}
            />
            <p className={dfCx("df-hint")}>Used for queue wait estimation (5–120 minutes).</p>
            {fieldErrors.avgConsultMinutes ? (
              <p className={dfCx("df-field-error")} role="alert">
                {fieldErrors.avgConsultMinutes}
              </p>
            ) : null}
          </label>

          <div className={dfCx("df-field")}>
            <span className={dfCx("df-label")}>Profile Status</span>
            <label className={dfCx("df-toggle-row")}>
              <input
                type="checkbox"
                checked={isActive}
                disabled={submitting}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              <span>Active (visible for patient booking and walk-in queues)</span>
            </label>
          </div>
        </div>
      </div>

      {submitError ? (
        <div className={dfCx("df-error-box")} role="alert">
          <p>{submitError}</p>
        </div>
      ) : null}

      <div className={dfCx("df-actions")}>
        <button
          type="button"
          className={dfCx("df-btn-secondary")}
          disabled={submitting}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button type="submit" className={dfCx("df-btn-primary")} disabled={submitting}>
          {submitting
            ? mode === "create"
              ? "Adding Doctor…"
              : "Saving Changes…"
            : mode === "create"
              ? "Add Doctor"
              : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
