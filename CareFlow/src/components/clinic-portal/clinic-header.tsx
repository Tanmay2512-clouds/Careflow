"use client";

import Link from "next/link";
import { User } from "@/lib/careflow-client";
import { Icon } from "@/components/careflow-ui";
import { AuthStatus } from "@/components/careflow-provider";
import { makeCssHelper } from "@/components/doctor-portal/doctor-types";
import styles from "@/components/clinic-header.module.css";

const chCx = makeCssHelper(styles as Record<string, string>);

export function getClinicPortalPageTitle(pathname: string): string {
  if (pathname === "/staff/appointments" || pathname.startsWith("/staff/appointments/")) {
    return "Appointments";
  }
  if (pathname === "/staff/queue" || pathname.startsWith("/staff/queue/")) {
    return "Queue Management";
  }
  if (pathname === "/staff/doctors/new") {
    return "Add Doctor";
  }
  if (pathname.startsWith("/staff/doctors/")) {
    return "Doctor Details";
  }
  if (pathname === "/staff/doctors") {
    return "Doctors";
  }
  return "Dashboard";
}

export function ClinicHeader({
  pathname,
  user,
  clinicName,
  authLoading,
  authStatus,
  drawerOpen,
  toggleRef,
  onToggleDrawer,
  onRetryAuth,
}: {
  pathname: string;
  user: User | null;
  clinicName: string | null;
  authLoading: boolean;
  authStatus: AuthStatus;
  drawerOpen: boolean;
  toggleRef: React.RefObject<HTMLButtonElement | null>;
  onToggleDrawer: () => void;
  onRetryAuth: () => Promise<void> | void;
}) {
  const pageTitle = getClinicPortalPageTitle(pathname);
  const isStaff = user?.role === "STAFF";

  return (
    <header className={chCx("ch-header")}>
      <div className={chCx("ch-container")}>
        <div className={chCx("ch-left")}>
          {isStaff ? (
            <button
              ref={toggleRef}
              type="button"
              className={chCx("ch-toggle")}
              aria-label={drawerOpen ? "Close clinic navigation" : "Open clinic navigation"}
              aria-expanded={drawerOpen}
              aria-controls="clinic-portal-drawer"
              onClick={onToggleDrawer}
            >
              <Icon name={drawerOpen ? "close" : "menu"} size={20} />
            </button>
          ) : null}

          <div className={chCx("ch-title-group")}>
            <p className={chCx("ch-page-title")}>{pageTitle}</p>
            {isStaff && clinicName ? (
              <span className={chCx("ch-clinic-pill")} title={clinicName}>
                {clinicName}
              </span>
            ) : null}
          </div>
        </div>

        <div className={chCx("ch-right")}>
          {authLoading ? (
            <div
              className={chCx("ch-skel-pill")}
              role="status"
              aria-busy="true"
              aria-label="Loading staff session"
            />
          ) : authStatus === "error" && !user ? (
            <div className={chCx("ch-error-bar")} role="status">
              <span className={chCx("ch-error-text")}>Session unavailable</span>
              <button
                type="button"
                className={chCx("ch-retry-btn")}
                onClick={() => void onRetryAuth()}
              >
                Retry
              </button>
              <Link href="/login" className={chCx("ch-signin-link")}>
                Sign In
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
