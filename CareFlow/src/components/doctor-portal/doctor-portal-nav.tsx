"use client";

import { useState } from "react";
import { getUserInitials } from "@/lib/careflow-client";
import { Icon } from "@/components/careflow-ui";
import {
  DoctorSessionProfile,
  DoctorWorkspaceTab,
  makeCssHelper,
} from "@/components/doctor-portal/doctor-types";
import styles from "@/components/doctor-navigation.module.css";

const drnCx = makeCssHelper(styles as Record<string, string>);

export function DoctorPortalNav({
  session,
  activeTab,
  onSelectTab,
  onSignOut,
  children,
}: {
  session: DoctorSessionProfile | null;
  activeTab: DoctorWorkspaceTab;
  onSelectTab: (tab: DoctorWorkspaceTab) => void;
  onSignOut: () => Promise<void> | void;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Fail closed when unauthenticated or missing associated doctor record
  if (!session || !session.doctor?.id) {
    return null;
  }

  const navigate = (tab: DoctorWorkspaceTab) => {
    setMenuOpen(false);
    setMobileOpen(false);
    onSelectTab(tab);
  };

  return (
    <div className={drnCx("drn-shell")}>
      <header className={drnCx("drn-header")}>
        <div className={drnCx("drn-container")}>
          <div className={drnCx("drn-left")}>
            <button
              type="button"
              className={drnCx("drn-brand")}
              onClick={() => navigate("dashboard")}
            >
              <span className="brand-mark">
                <Icon name="heart" size={19} />
              </span>
              <span>
                careflow<span className="brand-period">.</span>
              </span>
            </button>

            <nav className={drnCx("drn-nav")} aria-label="Doctor navigation">
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "dashboard" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("dashboard")}
              >
                Dashboard
              </button>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "appointments" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("appointments")}
              >
                My Appointments
              </button>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "queue" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("queue")}
              >
                Patient Queue
              </button>
            </nav>
          </div>

          <div className={drnCx("drn-right")}>
            <button
              type="button"
              className={drnCx("drn-profile-trigger")}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <span className={drnCx("drn-avatar")} aria-hidden="true">
                {getUserInitials(session.doctor.name) || "DR"}
              </span>
              <span>{session.doctor.name}</span>
              <Icon name="chevron" size={14} />
            </button>

            {menuOpen ? (
              <div className={drnCx("drn-dropdown")} role="menu" aria-label="Doctor account menu">
                <div className={drnCx("drn-dropdown-head")}>
                  <span className={drnCx("drn-dropdown-name")}>{session.doctor.name}</span>
                  <span className={drnCx("drn-dropdown-role")}>{session.doctor.specialty}</span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  className={drnCx("drn-dropdown-item")}
                  onClick={() => navigate("profile")}
                >
                  <Icon name="user" size={16} />
                  <span>My Profile</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={drnCx("drn-dropdown-item")}
                  onClick={() => navigate("schedule")}
                >
                  <Icon name="calendar" size={16} />
                  <span>My Schedule</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={drnCx("drn-dropdown-item")}
                  onClick={() => navigate("settings")}
                >
                  <Icon name="settings" size={16} />
                  <span>Settings</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={`${drnCx("drn-dropdown-item")} ${drnCx("drn-dropdown-danger")}`}
                  onClick={() => {
                    setMenuOpen(false);
                    void onSignOut();
                  }}
                >
                  <Icon name="logout" size={16} />
                  <span>Log Out</span>
                </button>
              </div>
            ) : null}

            <button
              type="button"
              className={drnCx("drn-mobile-btn")}
              aria-label={mobileOpen ? "Close doctor menu" : "Open doctor menu"}
              aria-expanded={mobileOpen}
              onClick={() => {
                setMenuOpen(false);
                setMobileOpen((o) => !o);
              }}
            >
              <Icon name={mobileOpen ? "close" : "menu"} size={20} />
            </button>
          </div>
        </div>

        {mobileOpen ? (
          <nav className={drnCx("drn-mobile-drawer")} aria-label="Mobile doctor navigation">
            <div className={drnCx("drn-mobile-list")}>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "dashboard" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("dashboard")}
              >
                Dashboard
              </button>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "appointments" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("appointments")}
              >
                My Appointments
              </button>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "queue" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("queue")}
              >
                Patient Queue
              </button>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "schedule" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("schedule")}
              >
                My Schedule
              </button>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "profile" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("profile")}
              >
                My Profile
              </button>
              <button
                type="button"
                className={`${drnCx("drn-nav-btn")} ${
                  activeTab === "settings" ? drnCx("drn-nav-btn-active") : ""
                }`}
                onClick={() => navigate("settings")}
              >
                Settings
              </button>
            </div>
          </nav>
        ) : null}
      </header>

      <main className={drnCx("drn-main")}>{children}</main>
    </div>
  );
}
