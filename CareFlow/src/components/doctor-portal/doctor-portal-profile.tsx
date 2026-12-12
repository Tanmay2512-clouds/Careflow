"use client";

import { sdCx } from "@/components/staff-shared";
import { DoctorSessionProfile, makeCssHelper } from "@/components/doctor-portal/doctor-types";
import styles from "@/components/doctor-profile.module.css";

const drpCx = makeCssHelper(styles as Record<string, string>);

export function DoctorPortalProfile({
  mode,
  session,
  onSignOut,
}: {
  mode: "profile" | "settings";
  session: DoctorSessionProfile;
  onSignOut: () => Promise<void> | void;
}) {
  return (
    <section
      className={drpCx("drp-page")}
      aria-label={mode === "profile" ? "My Profile" : "Doctor Settings"}
    >
      <div className={drpCx("drp-container")}>
        <header className={drpCx("drp-header")}>
          <h1 className={drpCx("drp-title")}>{mode === "profile" ? "My Profile" : "Settings"}</h1>
          <p className={drpCx("drp-subtitle")}>
            {mode === "profile"
              ? "Review your verified clinical profile and clinic association."
              : "Manage your doctor session and account security."}
          </p>
        </header>

        <div className={drpCx("drp-stack")}>
          {mode === "profile" ? (
            <section className={drpCx("drp-card")} aria-label="Doctor information">
              <h2 className={drpCx("drp-section-title")}>Doctor Information</h2>
              <dl className={drpCx("drp-grid")}>
                <div className={drpCx("drp-item")}>
                  <dt className={drpCx("drp-label")}>Full Name</dt>
                  <dd className={drpCx("drp-value")}>{session.doctor.name}</dd>
                </div>
                <div className={drpCx("drp-item")}>
                  <dt className={drpCx("drp-label")}>Specialization</dt>
                  <dd className={drpCx("drp-value")}>{session.doctor.specialty}</dd>
                </div>
                <div className={drpCx("drp-item")}>
                  <dt className={drpCx("drp-label")}>Qualification</dt>
                  <dd className={drpCx("drp-value")}>
                    {session.doctor.qualification || "Not specified"}
                  </dd>
                </div>
                <div className={drpCx("drp-item")}>
                  <dt className={drpCx("drp-label")}>Associated Clinic</dt>
                  <dd className={drpCx("drp-value")}>{session.clinic.name}</dd>
                </div>
                <div className={drpCx("drp-item")}>
                  <dt className={drpCx("drp-label")}>Registered Email</dt>
                  <dd className={drpCx("drp-value")}>{session.email}</dd>
                </div>
                <div className={drpCx("drp-item")}>
                  <dt className={drpCx("drp-label")}>Phone Number</dt>
                  <dd className={drpCx("drp-value")}>{session.phone || "Not provided"}</dd>
                </div>
              </dl>
              <p className={drpCx("drp-note")}>
                Doctor profile updates and clinic assignments are currently managed by clinic staff.
              </p>
            </section>
          ) : (
            <section className={drpCx("drp-card")} aria-label="Session settings">
              <h2 className={drpCx("drp-section-title")}>Session &amp; Account</h2>
              <p className={drpCx("drp-note")} style={{ marginTop: 0, marginBottom: 18 }}>
                Signed in as <strong>{session.email}</strong>. Password updates and persisted
                notification preferences require dedicated backend endpoints.
              </p>
              <button
                type="button"
                className={sdCx("sd-btn-danger-small")}
                style={{ height: 44, minHeight: 44, padding: "0 18px", fontSize: 14 }}
                onClick={() => void onSignOut()}
              >
                Log Out
              </button>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
