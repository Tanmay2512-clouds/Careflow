"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon } from "@/components/careflow-ui";
import styles from "@/components/settings.module.css";

function cx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export function SettingsView() {
  const router = useRouter();
  const { user, authLoading, authStatus, refreshAuth, signOut } = useCareFlow();

  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const loading = authLoading;
  const loadError = authStatus === "error" && !user;
  const unauthenticated = !authLoading && !loadError && !user;
  const account = user?.role === "PATIENT" ? user : null;

  useEffect(() => {
    if (authLoading || loadError) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fsettings");
      return;
    }
    if (user.role !== "PATIENT") {
      router.replace("/");
    }
  }, [authLoading, loadError, user, router]);

  const handleRetry = () => {
    void refreshAuth();
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLogoutError("");
    setLoggingOut(true);
    try {
      await signOut();
    } catch {
      setLogoutError("We could not sign you out right now. Please try again.");
      setLoggingOut(false);
    }
  };

  if (loading) {
    return (
      <div className={cx("st-page")}>
        <div className={cx("st-container")}>
          <header className={cx("st-header")}>
            <h1 className={cx("st-title")}>Settings</h1>
            <p className={cx("st-subtitle")}>Manage your account preferences and security.</p>
          </header>
          <div className={cx("st-stack")} aria-busy="true" aria-label="Loading settings">
            <div className={cx("st-card")}>
              <div className={cx("st-skeleton-line")} style={{ width: "30%", height: "22px", marginBottom: "16px" }} />
              <div className={cx("st-info-grid")}>
                <div className={cx("st-skeleton-line")} />
                <div className={cx("st-skeleton-line")} />
              </div>
            </div>
            <div className={cx("st-card")}>
              <div className={cx("st-skeleton-line")} style={{ width: "36%", height: "22px", marginBottom: "12px" }} />
              <div className={cx("st-skeleton-line")} style={{ width: "68%" }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={cx("st-page")}>
        <div className={cx("st-container")}>
          <header className={cx("st-header")}>
            <h1 className={cx("st-title")}>Settings</h1>
            <p className={cx("st-subtitle")}>Manage your account preferences and security.</p>
          </header>
          <div className={cx("st-state-card")} role="alert">
            <div className={`${cx("st-state-icon")} ${cx("st-state-icon-error")}`}>
              <Icon name="clock" size={28} />
            </div>
            <h2 className={cx("st-state-title")}>Unable to load account settings</h2>
            <p className={cx("st-state-desc")}>
              We could not retrieve your account settings right now. Please try again.
            </p>
            <button
              type="button"
              className={`button button-outline ${cx("st-state-btn")}`}
              onClick={handleRetry}
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (unauthenticated || !account) {
    return (
      <div className={cx("st-page")}>
        <div className={cx("st-container")}>
          <div className={cx("st-state-card")}>
            <div className={cx("st-state-icon")} aria-hidden="true">
              <Icon name="user" size={28} />
            </div>
            <h1 className={cx("st-state-title")}>Sign in to access settings</h1>
            <p className={cx("st-state-desc")}>
              Please sign in with your CareFlow patient account to manage your settings.
            </p>
            <Link
              href="/login?returnTo=%2Fsettings"
              className={`button button-primary ${cx("st-state-btn")}`}
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cx("st-page")}>
      <div className={cx("st-container")}>
        <header className={cx("st-header")}>
          <h1 className={cx("st-title")}>Settings</h1>
          <p className={cx("st-subtitle")}>Manage your account preferences and security.</p>
        </header>

        <div className={cx("st-stack")}>
          {/* Section A: Account */}
          <section className={cx("st-card")} aria-labelledby="settings-account-heading">
            <div className={cx("st-section-head")}>
              <h2 id="settings-account-heading" className={cx("st-section-title")}>
                Account
              </h2>
              <p className={cx("st-section-desc")}>Your signed-in CareFlow account details.</p>
            </div>

            <dl className={cx("st-info-grid")}>
              <div className={cx("st-field")}>
                <dt className={cx("st-label")}>Registered Email Address</dt>
                <dd className={cx("st-value")}>{account.email}</dd>
              </div>
              <div className={cx("st-field")}>
                <dt className={cx("st-label")}>Account Type</dt>
                <dd className={cx("st-value")}>Patient</dd>
              </div>
            </dl>

            <div className={cx("st-card-actions")}>
              <Link href="/profile" className={cx("st-secondary-btn")}>
                <Icon name="user" size={18} />
                <span>My Profile</span>
              </Link>
            </div>
          </section>

          {/* Section B: Security */}
          <section className={cx("st-card")} aria-labelledby="settings-security-heading">
            <div className={cx("st-section-head")}>
              <h2 id="settings-security-heading" className={cx("st-section-title")}>
                Security
              </h2>
              <p className={cx("st-section-desc")}>Password and account access management.</p>
            </div>

            <p className={cx("st-notice")}>
              Self-service password updates are not yet supported. Once backend password-change
              support is enabled, you will be able to update your password here.
            </p>
          </section>

          {/* Section D: Account Management */}
          <section className={cx("st-card")} aria-labelledby="settings-session-heading">
            <div className={cx("st-section-head")}>
              <h2 id="settings-session-heading" className={cx("st-section-title")}>
                Account management
              </h2>
              <p className={cx("st-section-desc")}>
                Sign out of CareFlow on this device to protect your session.
              </p>
            </div>

            <button
              type="button"
              disabled={loggingOut}
              className={cx("st-logout-btn")}
              onClick={() => void handleLogout()}
            >
              <Icon name="logout" size={18} />
              <span>{loggingOut ? "Logging Out…" : "Log Out"}</span>
            </button>

            {logoutError && (
              <p className={cx("st-error-inline")} role="alert">
                {logoutError}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
