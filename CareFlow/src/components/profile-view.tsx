"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getUserInitials } from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/profile.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export function ProfileView() {
  const router = useRouter();
  const { user, authLoading, authStatus, refreshAuth } = useCareFlow();

  const loading = authLoading;
  const loadError = authStatus === "error" && !user;
  const unauthenticated = !authLoading && !loadError && !user;
  const profile = user?.role === "PATIENT" ? user : null;

  useEffect(() => {
    if (authLoading || loadError) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fprofile");
      return;
    }
    if (user.role !== "PATIENT") {
      router.replace("/");
    }
  }, [authLoading, loadError, user, router]);

  const handleRetry = () => {
    void refreshAuth();
  };

  if (loading) {
    return (
      <div className={cx("pf-page")}>
        <div className={cx("pf-container")}>
          <header className={cx("pf-header")}>
            <h1 className={cx("pf-title")}>My Profile</h1>
            <p className={cx("pf-subtitle")}>View and manage your personal information.</p>
          </header>
          <div className={cx("pf-stack")} aria-busy="true" aria-label="Loading profile">
            <div className={cx("pf-card")}>
              <div className={cx("pf-overview")}>
                <div className={cx("pf-skeleton-avatar")} />
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div className={cx("pf-skeleton-line")} style={{ width: "42%", height: "24px" }} />
                  <div className={cx("pf-skeleton-line")} style={{ width: "55%" }} />
                </div>
              </div>
            </div>
            <div className={cx("pf-card")}>
              <div className={cx("pf-skeleton-line")} style={{ width: "36%", height: "22px", marginBottom: "16px" }} />
              <div className={cx("pf-info-grid")}>
                <div className={cx("pf-skeleton-line")} />
                <div className={cx("pf-skeleton-line")} />
                <div className={cx("pf-skeleton-line")} />
                <div className={cx("pf-skeleton-line")} />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={cx("pf-page")}>
        <div className={cx("pf-container")}>
          <header className={cx("pf-header")}>
            <h1 className={cx("pf-title")}>My Profile</h1>
            <p className={cx("pf-subtitle")}>View and manage your personal information.</p>
          </header>
          <div className={cx("pf-state-card")} role="alert">
            <div className={`${cx("pf-state-icon")} ${cx("pf-state-icon-error")}`}>
              <Icon name="clock" size={28} />
            </div>
            <h2 className={cx("pf-state-title")}>Unable to load your profile</h2>
            <p className={cx("pf-state-desc")}>
              We could not retrieve your account information right now. Please try again.
            </p>
            <button
              type="button"
              className={`button button-outline ${cx("pf-state-btn")}`}
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (unauthenticated || !profile) {
    return (
      <div className={cx("pf-page")}>
        <div className={cx("pf-container")}>
          <div className={cx("pf-state-card")}>
            <div className={cx("pf-state-icon")} aria-hidden="true">
              <Icon name="user" size={28} />
            </div>
            <h1 className={cx("pf-state-title")}>Sign in to view your profile</h1>
            <p className={cx("pf-state-desc")}>
              Please sign in with your CareFlow patient account to access your profile.
            </p>
            <Link
              href="/login?returnTo=%2Fprofile"
              className={`button button-primary ${cx("pf-state-btn")}`}
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const initials = getUserInitials(profile.name) || "PT";
  const phoneDisplay = profile.phone?.trim() || "";

  return (
    <div className={cx("pf-page")}>
      <div className={cx("pf-container")}>
        <header className={cx("pf-header")}>
          <h1 className={cx("pf-title")}>My Profile</h1>
          <p className={cx("pf-subtitle")}>View and manage your personal information.</p>
        </header>

        <div className={cx("pf-stack")}>
          {/* Section A: Profile Overview */}
          <section className={cx("pf-card")} aria-labelledby="profile-overview-heading">
            <h2 id="profile-overview-heading" className="sr-only">
              Profile overview
            </h2>
            <div className={cx("pf-overview")}>
              <div className={cx("pf-avatar")} aria-hidden="true">
                {initials}
              </div>
              <div className={cx("pf-overview-info")}>
                <p className={cx("pf-name")}>{profile.name}</p>
                <p className={cx("pf-email")}>{profile.email}</p>
                <span className={cx("pf-role-badge")}>Patient account</span>
              </div>
            </div>
          </section>

          {/* Section B: Personal Information */}
          <section className={cx("pf-card")} aria-labelledby="personal-info-heading">
            <div className={cx("pf-section-head")}>
              <h2 id="personal-info-heading" className={cx("pf-section-title")}>
                Personal information
              </h2>
              <p className={cx("pf-section-desc")}>
                Details associated with your CareFlow patient account.
              </p>
            </div>

            <dl className={cx("pf-info-grid")}>
              <div className={cx("pf-field")}>
                <dt className={cx("pf-label")}>Full Name</dt>
                <dd className={cx("pf-value")}>{profile.name}</dd>
              </div>
              <div className={cx("pf-field")}>
                <dt className={cx("pf-label")}>Email Address</dt>
                <dd className={cx("pf-value")}>{profile.email}</dd>
              </div>
              <div className={cx("pf-field")}>
                <dt className={cx("pf-label")}>Phone Number</dt>
                <dd
                  className={`${cx("pf-value")} ${
                    !phoneDisplay ? cx("pf-value-muted") : ""
                  }`}
                >
                  {phoneDisplay || "Not provided"}
                </dd>
              </div>
              <div className={cx("pf-field")}>
                <dt className={cx("pf-label")}>Account Type</dt>
                <dd className={cx("pf-value")}>Patient</dd>
              </div>
            </dl>

            <p className={cx("pf-readonly-note")}>
              Your profile information is currently read-only. Self-service profile editing will be
              enabled once backend profile update support is available.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
