"use client";

import Link from "next/link";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/get-started.module.css";

const PATIENT_FEATURES = [
  "Find clinics and doctors.",
  "Book appointments.",
  "Track visits and queue status.",
] as const;

const CLINIC_FEATURES = [
  "Manage clinic information.",
  "Manage doctors and schedules.",
  "Manage appointments and queues.",
] as const;

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export function GetStartedView() {
  return (
    <div className={cx("gs-page")}>
      <div className={cx("gs-container")}>
        <header className={cx("gs-header")}>
          <h1 className={cx("gs-title")}>Get started with CareFlow</h1>
          <p className={cx("gs-subtitle")}>
            Choose how you would like to use CareFlow.
          </p>
        </header>

        <div className={cx("gs-grid")}>
          {/* Patient Registration Card */}
          <article className={cx("gs-card")} aria-labelledby="patient-card-title">
            <div className={cx("gs-icon-box")} aria-hidden="true">
              <Icon name="user" size={28} />
            </div>
            <h2 id="patient-card-title" className={cx("gs-card-title")}>
              I&apos;m a Patient
            </h2>
            <p className={cx("gs-card-desc")}>
              Discover clinics, book appointments, and manage your healthcare visits.
            </p>
            <ul className={cx("gs-feature-list")}>
              {PATIENT_FEATURES.map((feature) => (
                <li key={feature} className={cx("gs-feature-item")}>
                  <span className={cx("gs-feature-icon")} aria-hidden="true">
                    <Icon name="check" size={18} />
                  </span>
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <div className={cx("gs-cta-wrap")}>
              <Link
                href="/register"
                className={`button button-primary button-full ${cx("gs-cta-btn")}`}
              >
                Continue as Patient
              </Link>
            </div>
          </article>

          {/* Clinic Registration Card */}
          <article className={cx("gs-card")} aria-labelledby="clinic-card-title">
            <div className={cx("gs-icon-box")} aria-hidden="true">
              <Icon name="clinic" size={28} />
            </div>
            <h2 id="clinic-card-title" className={cx("gs-card-title")}>
              I Manage a Clinic
            </h2>
            <p className={cx("gs-card-desc")}>
              Register your clinic and manage appointments, doctors, and patient queues.
            </p>
            <ul className={cx("gs-feature-list")}>
              {CLINIC_FEATURES.map((feature) => (
                <li key={feature} className={cx("gs-feature-item")}>
                  <span className={cx("gs-feature-icon")} aria-hidden="true">
                    <Icon name="check" size={18} />
                  </span>
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <div className={cx("gs-cta-wrap")}>
              <Link
                href="/register/clinic"
                className={`button button-primary button-full ${cx("gs-cta-btn")}`}
              >
                Register Your Clinic
              </Link>
            </div>
          </article>
        </div>

        <p className={cx("gs-bottom-prompt")}>
          <span>Already have an account?</span>
          <Link href="/login" className={cx("gs-signin-link")}>
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
