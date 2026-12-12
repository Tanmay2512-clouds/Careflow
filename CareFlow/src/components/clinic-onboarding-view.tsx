"use client";

import Link from "next/link";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/get-started.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export function ClinicOnboardingView() {
  return (
    <div className={cx("gs-page")}>
      <div className={cx("gs-container")}>
        <div className={cx("gs-notice-wrapper")}>
          <section className={cx("gs-notice-card")} aria-labelledby="onboarding-title">
            <div className={cx("gs-icon-box")} aria-hidden="true">
              <Icon name="clinic" size={28} />
            </div>
            <span className={cx("gs-notice-badge")}>Coming soon</span>
            <h1 id="onboarding-title" className={cx("gs-card-title")}>
              Clinic onboarding is not yet available
            </h1>
            <p className={cx("gs-card-desc")}>
              Self-service clinic registration, administrator verification, and clinic onboarding
              are not available yet. Please check back once clinic onboarding support is enabled.
            </p>
            <div className={cx("gs-notice-actions")}>
              <Link
                href="/get-started"
                className={`button button-primary ${cx("gs-notice-btn")}`}
              >
                Back to Get Started
              </Link>
              <Link
                href="/find-care"
                className={`button button-outline ${cx("gs-notice-btn")}`}
              >
                Explore Find Care
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
