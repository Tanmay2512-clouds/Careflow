"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getUserInitials, User } from "@/lib/careflow-client";
import { Icon, IconName } from "@/components/careflow-ui";
import { makeCssHelper } from "@/components/doctor-portal/doctor-types";
import styles from "@/components/clinic-sidebar.module.css";

const csCx = makeCssHelper(styles as Record<string, string>);

export type ClinicSidebarItem = {
  id: string;
  href: string;
  label: string;
  icon: IconName;
  matchPrefix?: string;
  action?: "clinic-info";
};

export const CLINIC_WORKSPACE_ITEMS: ClinicSidebarItem[] = [
  {
    id: "dashboard",
    href: "/staff/dashboard",
    label: "Dashboard",
    icon: "spark",
    matchPrefix: "/staff/dashboard",
  },
  {
    id: "appointments",
    href: "/staff/appointments",
    label: "Appointments",
    icon: "calendar",
    matchPrefix: "/staff/appointments",
  },
  {
    id: "queue",
    href: "/staff/queue",
    label: "Queue Management",
    icon: "clock",
    matchPrefix: "/staff/queue",
  },
];

export const CLINIC_MANAGEMENT_ITEMS: ClinicSidebarItem[] = [
  {
    id: "doctors",
    href: "/staff/doctors",
    label: "Doctors",
    icon: "user",
    matchPrefix: "/staff/doctors",
  },
  {
    id: "clinic",
    href: "/?tab=clinic",
    label: "Clinic Information",
    icon: "clinic",
    action: "clinic-info",
  },
];

export function matchesSegmentPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isClinicRouteActive(pathname: string, item: ClinicSidebarItem): boolean {
  if (!item.matchPrefix) return false;
  return matchesSegmentPrefix(pathname, item.matchPrefix);
}

function SidebarNavSections({
  pathname,
  collapsed,
  onNavigate,
  onOpenClinicInfo,
}: {
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
  onOpenClinicInfo: () => void;
}) {
  const sections: { label: string; items: ClinicSidebarItem[] }[] = [
    { label: "Workspace", items: CLINIC_WORKSPACE_ITEMS },
    { label: "Management", items: CLINIC_MANAGEMENT_ITEMS },
  ];

  return (
    <nav className={csCx("cs-scroll-nav")} aria-label="Clinic portal navigation">
      {sections.map((section) => (
        <div key={section.label} className={csCx("cs-section")}>
          <p className={csCx("cs-section-label")}>{section.label}</p>
          <div className={csCx("cs-nav-list")}>
            {section.items.map((item) => {
              const active = isClinicRouteActive(pathname, item);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`${csCx("cs-nav-link")} ${active ? csCx("cs-nav-link-active") : ""}`}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  onClick={() => {
                    if (item.action === "clinic-info") {
                      onOpenClinicInfo();
                    }
                    onNavigate?.();
                  }}
                >
                  <span className={csCx("cs-nav-icon")}>
                    <Icon name={item.icon} size={20} />
                  </span>
                  <span className={csCx("cs-nav-label")}>{item.label}</span>
                  {collapsed ? (
                    <span className={csCx("cs-tooltip")} role="tooltip">
                      {item.label}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SidebarAccountFooter({
  user,
  collapsed,
  onOpenProfile,
  onSignOut,
  onNavigate,
}: {
  user: User;
  collapsed: boolean;
  onOpenProfile: () => void;
  onSignOut: () => Promise<void> | void;
  onNavigate?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
      first?.focus();
    });
    const onOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEscape);
    };
  }, [menuOpen]);

  return (
    <div className={csCx("cs-account-footer")} ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={csCx("cs-account-trigger")}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Account menu for ${user.name}`}
        title={collapsed ? `${user.name} · Clinic Staff` : undefined}
        onClick={() => setMenuOpen((o) => !o)}
      >
        <span className={csCx("cs-account-ident")}>
          <span className={csCx("cs-avatar")} aria-hidden="true">
            {getUserInitials(user.name) || <Icon name="user" size={16} />}
          </span>
          <span className={csCx("cs-account-text")}>
            <span className={csCx("cs-account-name")}>{user.name}</span>
            <span className={csCx("cs-account-role")}>Clinic Staff</span>
          </span>
        </span>
        <span className={csCx("cs-account-caret")} aria-hidden="true">
          <Icon name="chevron" size={14} />
        </span>
      </button>

      {menuOpen ? (
        <div
          ref={menuRef}
          className={csCx("cs-account-menu")}
          role="menu"
          aria-label="Staff account menu"
          onKeyDown={(event) => {
            const items = Array.from(
              menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
            );
            if (!items.length) return;
            const idx = items.indexOf(document.activeElement as HTMLElement);
            if (event.key === "ArrowDown") {
              event.preventDefault();
              items[(idx + 1) % items.length]?.focus();
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              items[(idx - 1 + items.length) % items.length]?.focus();
            } else if (event.key === "Home") {
              event.preventDefault();
              items[0]?.focus();
            } else if (event.key === "End") {
              event.preventDefault();
              items[items.length - 1]?.focus();
            } else if (event.key === "Tab") {
              setMenuOpen(false);
            }
          }}
        >
          {user.email ? (
            <div className={csCx("cs-menu-head")}>
              <span className={csCx("cs-menu-email")}>{user.email}</span>
            </div>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className={csCx("cs-menu-item")}
            onClick={() => {
              setMenuOpen(false);
              onNavigate?.();
              onOpenProfile();
            }}
          >
            <Icon name="user" size={18} />
            <span>My Profile</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={`${csCx("cs-menu-item")} ${csCx("cs-menu-danger")}`}
            onClick={() => {
              setMenuOpen(false);
              onNavigate?.();
              void onSignOut();
            }}
          >
            <Icon name="logout" size={18} />
            <span>Log Out</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function ClinicSidebar({
  pathname,
  user,
  clinicName,
  authLoading,
  isStaff,
  collapsed,
  drawerOpen,
  triggerRef,
  onToggleCollapsed,
  onCloseDrawer,
  onOpenClinicInfo,
  onOpenProfile,
  onSignOut,
}: {
  pathname: string;
  user: User | null;
  clinicName: string | null;
  authLoading: boolean;
  isStaff: boolean;
  collapsed: boolean;
  drawerOpen: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onToggleCollapsed: () => void;
  onCloseDrawer: () => void;
  onOpenClinicInfo: () => void;
  onOpenProfile: () => void;
  onSignOut: () => Promise<void> | void;
}) {
  const drawerPanelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!drawerOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseDrawer();
        return;
      }

      if (event.key === "Tab" && drawerPanelRef.current) {
        const focusable = Array.from(
          drawerPanelRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen, onCloseDrawer, triggerRef]);

  return (
    <>
      <aside
        className={`${csCx("cs-sidebar")} ${
          collapsed ? csCx("cs-sidebar-collapsed") : ""
        }`}
        aria-label="Clinic sidebar"
      >
        <div className={csCx("cs-brand-section")}>
          <div className={csCx("cs-brand-row")}>
            <Link
              className={csCx("cs-brand-link")}
              href="/staff/dashboard"
              aria-label="CareFlow Clinic Dashboard"
              title={collapsed ? "CareFlow" : undefined}
            >
              <span className="brand-mark">
                <Icon name="heart" size={18} />
              </span>
              <span className={csCx("cs-brand-text")}>
                careflow<span className="brand-period">.</span>
              </span>
            </Link>

            <button
              type="button"
              className={csCx("cs-collapse-btn")}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={onToggleCollapsed}
            >
              <span
                className={`${csCx("cs-collapse-icon")} ${
                  collapsed ? csCx("cs-collapse-icon-collapsed") : ""
                }`}
              >
                <Icon name="chevron" size={16} />
              </span>
            </button>
          </div>

          {isStaff && clinicName ? (
            <div className={csCx("cs-clinic-meta")}>
              <span className={csCx("cs-clinic-kicker")}>Clinic Workspace</span>
              <p className={csCx("cs-clinic-name")}>{clinicName}</p>
            </div>
          ) : null}
        </div>

        {authLoading ? (
          <div className={csCx("cs-skel-wrap")} aria-hidden="true">
            <div className={csCx("cs-skel-item")} />
            <div className={csCx("cs-skel-item")} />
            <div className={csCx("cs-skel-item")} />
            <div className={csCx("cs-skel-item")} />
          </div>
        ) : isStaff && user ? (
          <>
            <SidebarNavSections
              pathname={pathname}
              collapsed={collapsed}
              onOpenClinicInfo={onOpenClinicInfo}
            />
            <SidebarAccountFooter
              user={user}
              collapsed={collapsed}
              onOpenProfile={onOpenProfile}
              onSignOut={onSignOut}
            />
          </>
        ) : null}
      </aside>

      {drawerOpen && isStaff && user ? (
        <div className={csCx("cs-drawer-root")} id="clinic-portal-drawer">
          <div
            className={csCx("cs-drawer-backdrop")}
            aria-hidden="true"
            onClick={onCloseDrawer}
          />
          <div
            ref={drawerPanelRef}
            className={csCx("cs-drawer-panel")}
            role="dialog"
            aria-modal="true"
            aria-label="Clinic navigation"
          >
            <div className={csCx("cs-drawer-head")}>
              <Link
                className={csCx("cs-brand-link")}
                href="/staff/dashboard"
                onClick={onCloseDrawer}
              >
                <span className="brand-mark">
                  <Icon name="heart" size={18} />
                </span>
                <span>
                  careflow<span className="brand-period">.</span>
                </span>
              </Link>
              <button
                ref={closeButtonRef}
                type="button"
                className={csCx("cs-drawer-close")}
                aria-label="Close clinic navigation"
                onClick={onCloseDrawer}
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            {clinicName ? (
              <div className={csCx("cs-drawer-clinic")}>
                <span className={csCx("cs-clinic-kicker")}>Clinic Workspace</span>
                <p className={csCx("cs-clinic-name")}>{clinicName}</p>
              </div>
            ) : null}

            <SidebarNavSections
              pathname={pathname}
              collapsed={false}
              onNavigate={onCloseDrawer}
              onOpenClinicInfo={onOpenClinicInfo}
            />

            <SidebarAccountFooter
              user={user}
              collapsed={false}
              onOpenProfile={onOpenProfile}
              onSignOut={onSignOut}
              onNavigate={onCloseDrawer}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
