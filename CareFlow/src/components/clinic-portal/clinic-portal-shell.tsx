"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useCareFlow } from "@/components/careflow-provider";
import { ClinicHeader } from "@/components/clinic-portal/clinic-header";
import { ClinicSidebar } from "@/components/clinic-portal/clinic-sidebar";
import { makeCssHelper } from "@/components/doctor-portal/doctor-types";
import styles from "@/components/clinic-layout.module.css";

const clCx = makeCssHelper(styles as Record<string, string>);

const SIDEBAR_PREF_KEY = "careflow_clinic_sidebar_collapsed";
const SIDEBAR_PREF_EVENT = "careflow:sidebar-pref";

function subscribeSidebarPref(onChange: () => void) {
  const handle = () => onChange();
  window.addEventListener("storage", handle);
  window.addEventListener(SIDEBAR_PREF_EVENT, handle);
  return () => {
    window.removeEventListener("storage", handle);
    window.removeEventListener(SIDEBAR_PREF_EVENT, handle);
  };
}

function getSidebarPrefSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

export function ClinicPortalShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    user,
    authLoading,
    authStatus,
    refreshAuth,
    signOut,
    staffData,
    openStaffProfile,
    openClinicInfo,
  } = useCareFlow();

  const collapsed = useSyncExternalStore(
    subscribeSidebarPref,
    getSidebarPrefSnapshot,
    () => false,
  );

  const [drawerOpenForPath, setDrawerOpenForPath] = useState<string | null>(null);
  const [fetchedClinicName, setFetchedClinicName] = useState<string | null>(null);
  const fetchedClinicIdRef = useRef<string | null>(null);
  const toggleButtonRef = useRef<HTMLButtonElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const isStaff = user?.role === "STAFF";
  const drawerOpen = Boolean(isStaff && drawerOpenForPath === pathname);
  const clinicName = staffData?.clinic?.name ?? fetchedClinicName;

  useEffect(() => {
    const el = workspaceRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (!el) return;
    el.inert = drawerOpen;
  }, [drawerOpen]);

  // Fetch clinic name at most once per clinicId for the persistent portal header/sidebar
  useEffect(() => {
    if (staffData?.clinic?.name) return;
    if (!isStaff || !user?.clinicId) return;
    if (fetchedClinicIdRef.current === user.clinicId) return;
    fetchedClinicIdRef.current = user.clinicId;

    let cancelled = false;
    fetch("/api/staff/clinic", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { clinic?: { name?: string } } | null) => {
        if (!cancelled && data?.clinic?.name) {
          setFetchedClinicName(data.clinic.name);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [isStaff, user?.clinicId, staffData?.clinic?.name]);

  const handleToggleCollapsed = useCallback(() => {
    try {
      window.localStorage.setItem(SIDEBAR_PREF_KEY, collapsed ? "0" : "1");
      window.dispatchEvent(new Event(SIDEBAR_PREF_EVENT));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [collapsed]);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpenForPath(null);
  }, []);

  if (!authLoading && !isStaff && authStatus !== "error") {
    return (
      <div className={clCx("cl-shell")}>
        <main className={clCx("cl-main")}>
          <div className={clCx("cl-main-inner")}>{children}</div>
        </main>
      </div>
    );
  }

  return (
    <div className={clCx("cl-shell")}>
      <ClinicSidebar
        pathname={pathname}
        user={user}
        clinicName={clinicName}
        authLoading={authLoading}
        isStaff={isStaff}
        collapsed={collapsed}
        drawerOpen={drawerOpen}
        triggerRef={toggleButtonRef}
        onToggleCollapsed={handleToggleCollapsed}
        onCloseDrawer={handleCloseDrawer}
        onOpenClinicInfo={openClinicInfo}
        onOpenProfile={openStaffProfile}
        onSignOut={signOut}
      />

      <div ref={workspaceRef} className={clCx("cl-workspace")}>
        <ClinicHeader
          pathname={pathname}
          user={user}
          clinicName={clinicName}
          authLoading={authLoading}
          authStatus={authStatus}
          drawerOpen={drawerOpen}
          toggleRef={toggleButtonRef}
          onToggleDrawer={() =>
            setDrawerOpenForPath((curr) => (curr === pathname ? null : pathname))
          }
          onRetryAuth={refreshAuth}
        />

        <main className={clCx("cl-main")}>
          <div className={clCx("cl-main-inner")}>{children}</div>
        </main>
      </div>
    </div>
  );
}
