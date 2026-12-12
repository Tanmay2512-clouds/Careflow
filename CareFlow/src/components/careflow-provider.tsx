"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  FormEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  api,
  Appointment,
  AuthMode,
  Doctor,
  getUserInitials,
  QueueEntry,
  StaffOverview,
  StaffTab,
  todayKey,
  User,
  View,
} from "@/lib/careflow-client";
import { Icon, Modal } from "@/components/careflow-ui";
import staffNavStyles from "@/components/staff-navigation.module.css";
import navbarShellStyles from "@/components/navbar-shell.module.css";
import siteFooterStyles from "@/components/site-footer.module.css";

function snCx(name: string): string {
  const mapped = (staffNavStyles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

function nbsCx(name: string): string {
  const mapped = (navbarShellStyles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

function sfCx(name: string): string {
  const mapped = (siteFooterStyles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";

const CLIENT_AUTH_TIMEOUT_MS = 8000;

type SessionCheckOutcome =
  | { kind: "authenticated"; user: User }
  | { kind: "unauthenticated" }
  | { kind: "error"; message: string };

let inflightMeRequest: Promise<SessionCheckOutcome> | null = null;

function fetchCurrentSession(): Promise<SessionCheckOutcome> {
  if (inflightMeRequest) return inflightMeRequest;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), CLIENT_AUTH_TIMEOUT_MS);

  inflightMeRequest = fetch("/api/auth/me", {
    credentials: "same-origin",
    cache: "no-store",
    signal: controller.signal,
  })
    .then(async (response): Promise<SessionCheckOutcome> => {
      if (response.status === 401) {
        return { kind: "unauthenticated" };
      }
      if (!response.ok) {
        return {
          kind: "error",
          message: "Unable to verify session right now.",
        };
      }
      const data = (await response.json().catch(() => null)) as { user?: User | null } | null;
      if (!data || !("user" in data)) {
        return {
          kind: "error",
          message: "Invalid session response from server.",
        };
      }
      if (!data.user) {
        return { kind: "unauthenticated" };
      }
      return { kind: "authenticated", user: data.user };
    })
    .catch((reason: unknown): SessionCheckOutcome => {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return {
          kind: "error",
          message: "Session verification timed out.",
        };
      }
      return {
        kind: "error",
        message: "Network error while checking session.",
      };
    })
    .finally(() => {
      window.clearTimeout(timeoutId);
      inflightMeRequest = null;
    });

  return inflightMeRequest;
}

type CareFlowContextValue = {
  user: User | null;
  authLoading: boolean;
  authStatus: AuthStatus;
  authError: string;
  refreshAuth: () => Promise<void>;
  view: View;
  staffTab: StaffTab;
  setStaffTab: (tab: StaffTab) => void;
  navigateTo: (targetView: View, targetStaffTab?: StaffTab, sectionId?: string) => void;
  openAuthModal: (mode: AuthMode, role?: "PATIENT" | "STAFF") => void;
  completeAuth: (user: User, options?: { returnTo?: string | null; isNewAccount?: boolean }) => Promise<void>;
  signOut: () => Promise<void>;
  openClinic: (id: string) => Promise<void>;
  refreshPatient: () => Promise<void>;
  patientAppointments: Appointment[];
  patientQueue: QueueEntry[];
  activeQueue: QueueEntry[];
  appointmentAction: (id: string, action: "cancel" | "checkin") => Promise<void>;
  staffData: StaffOverview | null;
  staffDoctors: Doctor[];
  staffDay: string;
  setStaffDay: (day: string) => void;
  refreshStaff: (day?: string) => Promise<void>;
  runQueueAction: (id: string, action: "START" | "COMPLETE" | "CANCEL" | "NO_SHOW") => Promise<void>;
  working: boolean;
  setNotice: (message: string) => void;
  setError: (message: string) => void;
  openStaffProfile: () => void;
  openClinicInfo: () => void;
};

const CareFlowContext = createContext<CareFlowContextValue | null>(null);

export function useCareFlow() {
  const value = useContext(CareFlowContext);
  if (!value) {
    throw new Error("useCareFlow must be used inside CareFlowProvider.");
  }
  return value;
}

export function CareFlowProvider({
  children,
  initialUser = null,
  initialAuthStatus = "loading",
}: {
  children: React.ReactNode;
  initialUser?: User | null;
  initialAuthStatus?: "loading" | "authenticated" | "unauthenticated";
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [user, setUser] = useState<User | null>(initialUser);
  const [authStatus, setAuthStatus] = useState<AuthStatus>(initialAuthStatus);
  const [authError, setAuthError] = useState("");
  const authLoading = authStatus === "loading";
  const userRef = useRef<User | null>(initialUser);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const [view, setView] = useState<View>(initialUser?.role === "STAFF" ? "staff" : "discover");
  const [staffTab, setStaffTab] = useState<StaffTab>("overview");
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [registerRole, setRegisterRole] = useState<"PATIENT" | "STAFF">("PATIENT");

  const [patientAppointments, setPatientAppointments] = useState<Appointment[]>([]);
  const [patientQueue, setPatientQueue] = useState<QueueEntry[]>([]);
  const [staffData, setStaffData] = useState<StaffOverview | null>(null);
  const [staffDoctors, setStaffDoctors] = useState<Doctor[]>([]);
  const [staffDay, setStaffDay] = useState(todayKey());

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [staffProfileOpen, setStaffProfileOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profileDropdownRef = useRef<HTMLDivElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (profileMenuOpen) {
          setProfileMenuOpen(false);
          profileTriggerRef.current?.focus();
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          mobileMenuButtonRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [profileMenuOpen, mobileMenuOpen]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const firstItem = profileDropdownRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
      firstItem?.focus();
    });
    const handleOutsideClick = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  const closeMenus = useCallback(() => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
  }, []);

  const navigateTo = useCallback(
    (targetView: View, targetStaffTab?: StaffTab, sectionId?: string) => {
      setView(targetView);
      if (targetStaffTab) {
        setStaffTab(targetStaffTab);
      }
      closeMenus();
      if (targetView === "visits") {
        if (pathname !== "/my-visits") {
          router.push("/my-visits");
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
      if (targetView === "staff") {
        if (targetStaffTab === "appointments") {
          router.push("/staff/appointments");
          return;
        }
        if (targetStaffTab === "queue") {
          router.push("/staff/queue");
          return;
        }
        if (targetStaffTab === "doctors") {
          router.push("/staff/doctors");
          return;
        }
        if (targetStaffTab === "clinic") {
          if (pathname !== "/") {
            router.push("/?tab=clinic");
          }
          return;
        }
        router.push("/staff/dashboard");
        return;
      }
      if (pathname !== "/") {
        router.push(sectionId ? `/#${sectionId}` : "/");
        return;
      }
      if (sectionId) {
        window.setTimeout(() => {
          document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth" });
        }, 0);
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [closeMenus, pathname, router],
  );

  const openAuthModal = useCallback(
    (mode: AuthMode, role: "PATIENT" | "STAFF" = "PATIENT") => {
      setError("");
      setRegisterRole(role);
      closeMenus();
      setAuthMode(mode);
    },
    [closeMenus],
  );

  const refreshPatient = useCallback(async () => {
    const [appointments, queue] = await Promise.all([
      api<{ appointments: Appointment[] }>("/api/appointments"),
      api<{ entries: QueueEntry[] }>("/api/me/queue"),
    ]);
    setPatientAppointments(appointments.appointments);
    setPatientQueue(queue.entries);
  }, []);

  const refreshStaff = useCallback(
    async (day = staffDay) => {
      const [overview, doctors] = await Promise.all([
        api<StaffOverview>(`/api/staff/overview?day=${day}`),
        api<{ doctors: Doctor[] }>("/api/staff/doctors"),
      ]);
      setStaffData(overview);
      setStaffDoctors(doctors.doctors);
    },
    [staffDay],
  );

  const applySessionOutcome = useCallback(
    (outcome: SessionCheckOutcome, { preserveUserOnError }: { preserveUserOnError: boolean }) => {
      if (outcome.kind === "authenticated") {
        setUser(outcome.user);
        setAuthStatus("authenticated");
        setAuthError("");
        if (outcome.user.role === "STAFF") {
          setView("staff");
        }
        return;
      }
      if (outcome.kind === "unauthenticated") {
        setUser(null);
        setAuthStatus("unauthenticated");
        setAuthError("");
        return;
      }
      if (preserveUserOnError && userRef.current) {
        setAuthStatus("authenticated");
        setAuthError(outcome.message);
        setError(outcome.message);
        return;
      }
      setUser(null);
      setAuthStatus("error");
      setAuthError(outcome.message);
    },
    [],
  );

  const refreshAuth = useCallback(async () => {
    if (!userRef.current) {
      setAuthStatus("loading");
      setAuthError("");
    }
    const outcome = await fetchCurrentSession();
    applySessionOutcome(outcome, { preserveUserOnError: true });
  }, [applySessionOutcome]);

  useEffect(() => {
    if (initialAuthStatus !== "loading") return;
    let active = true;
    fetchCurrentSession().then((outcome) => {
      if (!active) return;
      applySessionOutcome(outcome, { preserveUserOnError: false });
    });
    return () => {
      active = false;
    };
  }, [initialAuthStatus, applySessionOutcome]);

  useEffect(() => {
    if (!user || user.role !== "PATIENT") return;
    let interval: number | undefined;
    const initial = window.setTimeout(() => {
      refreshPatient().catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Could not load your visits."),
      );
      interval = window.setInterval(() => {
        refreshPatient().catch(() => undefined);
      }, 20000);
    }, 0);
    return () => {
      window.clearTimeout(initial);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [user, refreshPatient]);

  useEffect(() => {
    if (!user || user.role !== "STAFF") return;
    if (pathname.startsWith("/staff/")) return;
    let interval: number | undefined;
    const initial = window.setTimeout(() => {
      refreshStaff(staffDay).catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Could not load the clinic dashboard."),
      );
      interval = window.setInterval(() => {
        refreshStaff(staffDay).catch(() => undefined);
      }, 20000);
    }, 0);
    return () => {
      window.clearTimeout(initial);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [user, staffDay, refreshStaff, pathname]);

  const activeQueue = useMemo(
    () => patientQueue.filter((entry) => ["WAITING", "IN_CONSULTATION"].includes(entry.status)),
    [patientQueue],
  );

  const openClinic = useCallback(
    async (id: string) => {
      setError("");
      closeMenus();
      router.push(`/clinics/${id}`);
    },
    [closeMenus, router],
  );

  const completeAuth = useCallback(
    async (authenticatedUser: User, options?: { returnTo?: string | null; isNewAccount?: boolean }) => {
      setUser(authenticatedUser);
      setAuthStatus("authenticated");
      setAuthError("");
      setAuthMode(null);
      closeMenus();
      const firstName = authenticatedUser.name ? `, ${authenticatedUser.name.split(" ")[0]}` : "";
      setNotice(options?.isNewAccount ? `Account created! Welcome${firstName}.` : `Welcome${firstName}!`);

      if (authenticatedUser.role === "STAFF") {
        setStaffTab("overview");
        setView("staff");
        router.push("/staff/dashboard");
        return;
      }

      if (pathname.startsWith("/clinics/")) {
        await refreshPatient();
        return;
      }

      setView("visits");
      await refreshPatient();
      const rawReturn = options?.returnTo;
      const isSafeReturn =
        Boolean(rawReturn) &&
        rawReturn!.startsWith("/") &&
        !rawReturn!.startsWith("//") &&
        !rawReturn!.startsWith("/login") &&
        !rawReturn!.startsWith("/register");
      const target = isSafeReturn && rawReturn ? rawReturn : "/my-visits";
      if (pathname !== target) router.push(target);
    },
    [closeMenus, pathname, refreshPatient, router],
  );

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const mode = authMode ?? "login";
    const payload: Record<string, string> = {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    };
    if (mode === "register") {
      payload.name = String(form.get("name") ?? "");
      payload.phone = String(form.get("phone") ?? "");
      payload.role = String(form.get("role") ?? "PATIENT");
      if (payload.role === "STAFF") {
        payload.clinicName = String(form.get("clinicName") ?? "");
        payload.clinicAddress = String(form.get("clinicAddress") ?? "");
        payload.clinicCity = String(form.get("clinicCity") ?? "");
        payload.clinicPhone = String(form.get("clinicPhone") ?? "");
      }
    }
    setWorking(true);
    setError("");
    try {
      const result = await api<{ user: User }>(`/api/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      await completeAuth(result.user, { isNewAccount: mode === "register" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not sign in.");
    } finally {
      setWorking(false);
    }
  }

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
    setAuthStatus("unauthenticated");
    setAuthError("");
    setView("discover");
    setStaffTab("overview");
    setStaffData(null);
    setStaffDoctors([]);
    setPatientAppointments([]);
    setPatientQueue([]);
    closeMenus();
    if (pathname !== "/") {
      router.push("/");
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setNotice("You have been signed out.");
  }, [closeMenus, pathname, router]);

  const appointmentAction = useCallback(
    async (id: string, action: "cancel" | "checkin") => {
      setWorking(true);
      setError("");
      try {
        if (action === "checkin") {
          const result = await api<{ entry: QueueEntry }>(`/api/appointments/${id}/checkin`, { method: "POST" });
          setNotice(`Checked in. Your token is ${result.entry.tokenCode}.`);
        } else {
          await api(`/api/appointments/${id}`, { method: "PATCH", body: JSON.stringify({ action }) });
          setNotice("Appointment cancelled.");
        }
        await refreshPatient();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not update appointment.");
      } finally {
        setWorking(false);
      }
    },
    [refreshPatient],
  );

  const runQueueAction = useCallback(
    async (id: string, action: "START" | "COMPLETE" | "CANCEL" | "NO_SHOW") => {
      setWorking(true);
      setError("");
      try {
        await api(`/api/queue/${id}`, { method: "PATCH", body: JSON.stringify({ action }) });
        await refreshStaff();
        setNotice(action === "START" ? "Patient marked in consultation." : `Queue token ${action.toLowerCase()}.`);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not update the queue.");
      } finally {
        setWorking(false);
      }
    },
    [refreshStaff],
  );

  const openStaffProfile = useCallback(() => {
    closeMenus();
    setStaffProfileOpen(true);
  }, [closeMenus]);

  const openClinicInfo = useCallback(() => {
    setView("staff");
    setStaffTab("clinic");
    closeMenus();
  }, [closeMenus]);

  const contextValue = useMemo<CareFlowContextValue>(
    () => ({
      user,
      authLoading,
      authStatus,
      authError,
      refreshAuth,
      view,
      staffTab,
      setStaffTab,
      navigateTo,
      openAuthModal,
      completeAuth,
      signOut,
      openClinic,
      refreshPatient,
      patientAppointments,
      patientQueue,
      activeQueue,
      appointmentAction,
      staffData,
      staffDoctors,
      staffDay,
      setStaffDay,
      refreshStaff,
      runQueueAction,
      working,
      setNotice,
      setError,
      openStaffProfile,
      openClinicInfo,
    }),
    [
      user,
      authLoading,
      authStatus,
      authError,
      refreshAuth,
      view,
      staffTab,
      navigateTo,
      openAuthModal,
      completeAuth,
      signOut,
      openClinic,
      refreshPatient,
      patientAppointments,
      patientQueue,
      activeQueue,
      appointmentAction,
      staffData,
      staffDoctors,
      staffDay,
      refreshStaff,
      runQueueAction,
      working,
      openStaffProfile,
      openClinicInfo,
    ],
  );

  const isFindCarePage = pathname === "/find-care";
  const isMyVisitsPage = pathname === "/my-visits";
  const isClinicPortalRoute = pathname.startsWith("/staff");
  const useStaffShell = user?.role === "STAFF" || (authLoading && isClinicPortalRoute);

  return (
    <CareFlowContext.Provider value={contextValue}>
      <div className="app-shell">
        {!isClinicPortalRoute && (
        <header className={useStaffShell ? snCx("sn-header") : "site-header"}>
          <div
            className={`${useStaffShell ? snCx("sn-container") : "header-container"} ${
              useStaffShell && authLoading ? nbsCx("nbs-staff-loading") : ""
            }`}
          >
            <div className={useStaffShell ? snCx("sn-left") : "header-left"}>
              <Link
                className="brand"
                href={user?.role === "STAFF" ? "/staff/dashboard" : "/"}
                onClick={() => {
                  if (user?.role === "STAFF") {
                    setStaffTab("overview");
                    setView("staff");
                  } else {
                    setView("discover");
                  }
                  closeMenus();
                }}
              >
                <span className="brand-mark"><Icon name="heart" size={19} /></span>
                <span>careflow<span className="brand-period">.</span></span>
              </Link>

              {authLoading && useStaffShell && (
                <div className={nbsCx("nbs-staff-skeleton-nav")} aria-hidden="true">
                  <span className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-link")}`} />
                  <span className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-link-wide")}`} />
                  <span className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-link-wide")}`} />
                  <span className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-link")}`} />
                </div>
              )}

              {!authLoading && user?.role === "STAFF" && (
                <nav className={snCx("sn-nav")} aria-label="Clinic navigation">
                  <Link
                    href="/staff/dashboard"
                    className={`${snCx("sn-nav-link")} ${pathname === "/staff/dashboard" ? snCx("sn-nav-link-active") : ""}`}
                    onClick={closeMenus}
                  >
                    Dashboard
                  </Link>
                  <Link
                    href="/staff/appointments"
                    className={`${snCx("sn-nav-link")} ${pathname === "/staff/appointments" ? snCx("sn-nav-link-active") : ""}`}
                    onClick={closeMenus}
                  >
                    Appointments
                  </Link>
                  <Link
                    href="/staff/queue"
                    className={`${snCx("sn-nav-link")} ${pathname === "/staff/queue" ? snCx("sn-nav-link-active") : ""}`}
                    onClick={closeMenus}
                  >
                    Queue Management
                  </Link>
                  <Link
                    href="/staff/doctors"
                    className={`${snCx("sn-nav-link")} ${pathname.startsWith("/staff/doctors") ? snCx("sn-nav-link-active") : ""}`}
                    onClick={closeMenus}
                  >
                    Doctors
                  </Link>
                </nav>
              )}
            </div>

            {authLoading && (
              <div
                className={nbsCx("nbs-loading-right")}
                role="status"
                aria-busy="true"
                aria-label="Loading navigation"
              >
                {!useStaffShell && (
                  <div className={nbsCx("nbs-skeleton-nav")} aria-hidden="true">
                    <span className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-link")}`} />
                    <span className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-link-wide")}`} />
                  </div>
                )}
                <span
                  className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-profile")}`}
                  aria-hidden="true"
                />
                <span
                  className={`${nbsCx("nbs-skeleton-bar")} ${nbsCx("nbs-skeleton-mobile")}`}
                  aria-hidden="true"
                />
                <span className={nbsCx("nbs-sr-only")}>Verifying your session…</span>
              </div>
            )}

            {!authLoading && authStatus === "error" && !user && (
              <div className={nbsCx("nbs-error-group")} role="status">
                {!pathname.startsWith("/staff") && (
                  <Link
                    href="/find-care"
                    className={`${isFindCarePage ? "nav-link nav-link-active" : "nav-link"} desktop-guest-nav`}
                    onClick={closeMenus}
                  >
                    Find Care
                  </Link>
                )}
                <span className={nbsCx("nbs-error-pill")}>Session unavailable</span>
                <button
                  type="button"
                  className={nbsCx("nbs-retry-btn")}
                  aria-label="Retry session verification"
                  onClick={() => void refreshAuth()}
                >
                  Retry
                </button>
                <button
                  ref={mobileMenuButtonRef}
                  type="button"
                  className={useStaffShell ? `${snCx("sn-mobile-btn")} mobile-menu-button` : "mobile-menu-button"}
                  aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-navigation-drawer"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setMobileMenuOpen((open) => !open);
                  }}
                >
                  <Icon name={mobileMenuOpen ? "close" : "menu"} size={22} />
                </button>
              </div>
            )}

            {!authLoading && (authStatus !== "error" || Boolean(user)) && (
              <div className={`header-right ${!user ? "header-right-guest" : user.role === "PATIENT" ? "header-right-patient" : ""}`}>
                {user ? (
                  <>
                    {user.role === "PATIENT" && (
                      <nav className="desktop-patient-nav" aria-label="Main navigation">
                        <Link
                          href="/find-care"
                          className={isFindCarePage ? "nav-link nav-link-active" : "nav-link"}
                          onClick={closeMenus}
                        >
                          Find Care
                        </Link>
                        <Link
                          href="/my-visits"
                          className={isMyVisitsPage ? "nav-link nav-link-active" : "nav-link"}
                          onClick={closeMenus}
                        >
                          My Visits
                        </Link>
                      </nav>
                    )}
                    <div className="profile-menu-container desktop-profile-menu" ref={profileMenuRef}>
                      <button
                        ref={profileTriggerRef}
                        type="button"
                        className="profile-trigger"
                        aria-haspopup="menu"
                        aria-expanded={profileMenuOpen}
                        aria-controls={profileMenuOpen ? "account-profile-menu" : undefined}
                        aria-label={`Account menu for ${user.name}`}
                        onClick={() => setProfileMenuOpen((open) => !open)}
                      >
                        <span className="avatar" aria-hidden="true">
                          {getUserInitials(user.name) || <Icon name="user" size={16} />}
                        </span>
                        <span className="account-name-text">{user.name}</span>
                        <span className={`profile-chevron ${profileMenuOpen ? "profile-chevron-open" : ""}`}>
                          <Icon name="chevron" size={14} />
                        </span>
                      </button>
                      {profileMenuOpen && (
                        <div
                          id="account-profile-menu"
                          ref={profileDropdownRef}
                          className="profile-dropdown"
                          role="menu"
                          aria-label="Account menu"
                          onKeyDown={(event) => {
                            const items = Array.from(
                              profileDropdownRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
                            );
                            if (!items.length) return;
                            const activeIndex = items.indexOf(document.activeElement as HTMLElement);
                            if (event.key === "ArrowDown") {
                              event.preventDefault();
                              items[(activeIndex + 1) % items.length]?.focus();
                            } else if (event.key === "ArrowUp") {
                              event.preventDefault();
                              items[(activeIndex - 1 + items.length) % items.length]?.focus();
                            } else if (event.key === "Home") {
                              event.preventDefault();
                              items[0]?.focus();
                            } else if (event.key === "End") {
                              event.preventDefault();
                              items[items.length - 1]?.focus();
                            } else if (event.key === "Tab") {
                              setProfileMenuOpen(false);
                            }
                          }}
                        >
                          <div className="dropdown-user-card">
                            <span className="dropdown-user-name">{user.name}</span>
                            {user.email && <span className="dropdown-user-email">{user.email}</span>}
                            <span className={`dropdown-role-badge ${user.role === "STAFF" ? "badge-staff" : "badge-patient"}`}>
                              {user.role === "STAFF" ? "Clinic Staff" : "Patient"}
                            </span>
                          </div>
                          {user.role === "PATIENT" && (
                            <>
                              <div className="dropdown-divider" />
                              <Link
                                href="/profile"
                                className="dropdown-item"
                                role="menuitem"
                                onClick={closeMenus}
                              >
                                <Icon name="user" size={18} />
                                <span>My Profile</span>
                              </Link>
                              <Link
                                href="/settings"
                                className="dropdown-item"
                                role="menuitem"
                                onClick={closeMenus}
                              >
                                <Icon name="settings" size={18} />
                                <span>Settings</span>
                              </Link>
                            </>
                          )}
                          {user.role === "STAFF" && (
                            <>
                              <div className="dropdown-divider" />
                              <button
                                type="button"
                                className="dropdown-item"
                                role="menuitem"
                                onClick={() => {
                                  closeMenus();
                                  setStaffProfileOpen(true);
                                }}
                              >
                                <Icon name="user" size={18} />
                                <span>Staff Profile</span>
                              </button>
                              <Link
                                href="/?tab=clinic"
                                className="dropdown-item"
                                role="menuitem"
                                onClick={() => {
                                  setView("staff");
                                  setStaffTab("clinic");
                                  closeMenus();
                                }}
                              >
                                <Icon name="pin" size={18} />
                                <span>Clinic Information</span>
                              </Link>
                              <Link
                                href="/?tab=clinic"
                                className="dropdown-item"
                                role="menuitem"
                                onClick={() => {
                                  setView("staff");
                                  setStaffTab("clinic");
                                  closeMenus();
                                }}
                              >
                                <Icon name="settings" size={18} />
                                <span>Settings</span>
                              </Link>
                            </>
                          )}
                          <div className="dropdown-divider" />
                          <button
                            type="button"
                            className="dropdown-item dropdown-item-signout"
                            role="menuitem"
                            onClick={() => {
                              setProfileMenuOpen(false);
                              void signOut();
                            }}
                          >
                            <Icon name="logout" size={18} />
                            <span>Log Out</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <nav className="desktop-guest-nav" aria-label="Main navigation">
                    <Link
                      href="/find-care"
                      className={isFindCarePage ? "nav-link nav-link-active" : "nav-link"}
                      onClick={closeMenus}
                    >
                      Find Care
                    </Link>
                    <div className="desktop-auth-actions">
                      <Link
                        href="/login"
                        className="button button-outline header-action-button"
                        onClick={closeMenus}
                      >
                        Sign In
                      </Link>
                      <Link
                        href="/get-started"
                        className="button button-primary header-action-button"
                        onClick={closeMenus}
                      >
                        Get Started
                      </Link>
                    </div>
                  </nav>
                )}

                <button
                  ref={mobileMenuButtonRef}
                  type="button"
                  className={
                    user?.role === "STAFF"
                      ? `${snCx("sn-mobile-btn")} mobile-menu-button`
                      : "mobile-menu-button"
                  }
                  aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-navigation-drawer"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setMobileMenuOpen((open) => !open);
                  }}
                >
                  <Icon name={mobileMenuOpen ? "close" : "menu"} size={22} />
                </button>
              </div>
            )}
          </div>
        </header>
        )}

        {!isClinicPortalRoute && !authLoading && mobileMenuOpen && (
          <div className="mobile-drawer-root" id="mobile-navigation-drawer">
            <div
              className="mobile-drawer-backdrop"
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
            />
            <nav
              className="mobile-drawer-content"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation drawer"
            >
              <div className="mobile-drawer-header">
                <Link
                  className="brand"
                  href="/"
                  onClick={() => {
                    if (user?.role === "STAFF") {
                      setStaffTab("overview");
                      setView("staff");
                    } else {
                      setView("discover");
                    }
                    closeMenus();
                  }}
                >
                  <span className="brand-mark"><Icon name="heart" size={18} /></span>
                  <span>careflow<span className="brand-period">.</span></span>
                </Link>
                <button
                  type="button"
                  className="icon-button mobile-drawer-close"
                  aria-label="Close menu"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Icon name="close" size={20} />
                </button>
              </div>

              {user && (
                <div className="mobile-user-card">
                  <span className="avatar avatar-large" aria-hidden="true">
                    {getUserInitials(user.name) || <Icon name="user" size={20} />}
                  </span>
                  <div className="mobile-user-info">
                    <span className="mobile-user-name">{user.name}</span>
                    {user.email && <span className="mobile-user-email">{user.email}</span>}
                    <span className={`dropdown-role-badge ${user.role === "STAFF" ? "badge-staff" : "badge-patient"}`}>
                      {user.role === "STAFF" ? "Clinic Staff" : "Patient"}
                    </span>
                  </div>
                </div>
              )}

              <div className="mobile-nav-links">
                {!user && (
                  <Link
                    href="/find-care"
                    className={`mobile-nav-item ${isFindCarePage ? "mobile-nav-item-active" : ""}`}
                    onClick={closeMenus}
                  >
                    <Icon name="search" size={20} />
                    <span>Find Care</span>
                  </Link>
                )}
                {user?.role === "PATIENT" && (
                  <>
                    <Link
                      href="/find-care"
                      className={`mobile-nav-item ${isFindCarePage ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="search" size={20} />
                      <span>Find Care</span>
                    </Link>
                    <Link
                      href="/my-visits"
                      className={`mobile-nav-item ${isMyVisitsPage ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="calendar" size={20} />
                      <span>My Visits</span>
                    </Link>
                    <Link
                      href="/profile"
                      className={`mobile-nav-item ${pathname === "/profile" ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="user" size={20} />
                      <span>My Profile</span>
                    </Link>
                    <Link
                      href="/settings"
                      className={`mobile-nav-item ${pathname === "/settings" ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="settings" size={20} />
                      <span>Settings</span>
                    </Link>
                  </>
                )}
                {user?.role === "STAFF" && (
                  <>
                    <div className="mobile-nav-heading">Clinic Operations</div>
                    <Link
                      href="/staff/dashboard"
                      className={`mobile-nav-item ${pathname === "/staff/dashboard" ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="spark" size={20} />
                      <span>Dashboard</span>
                    </Link>
                    <Link
                      href="/staff/appointments"
                      className={`mobile-nav-item ${pathname === "/staff/appointments" ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="calendar" size={20} />
                      <span>Appointments</span>
                    </Link>
                    <Link
                      href="/staff/queue"
                      className={`mobile-nav-item ${pathname === "/staff/queue" ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="clock" size={20} />
                      <span>Queue Management</span>
                    </Link>
                    <Link
                      href="/staff/doctors"
                      className={`mobile-nav-item ${pathname.startsWith("/staff/doctors") ? "mobile-nav-item-active" : ""}`}
                      onClick={closeMenus}
                    >
                      <Icon name="user" size={20} />
                      <span>Doctors</span>
                    </Link>
                    <Link
                      href="/?tab=clinic"
                      className={`mobile-nav-item ${pathname === "/" && staffTab === "clinic" ? "mobile-nav-item-active" : ""}`}
                      onClick={() => {
                        setView("staff");
                        setStaffTab("clinic");
                        closeMenus();
                      }}
                    >
                      <Icon name="pin" size={20} />
                      <span>Clinic Information</span>
                    </Link>
                    <button
                      type="button"
                      className="mobile-nav-item"
                      onClick={() => {
                        closeMenus();
                        setStaffProfileOpen(true);
                      }}
                    >
                      <Icon name="settings" size={20} />
                      <span>Staff Profile</span>
                    </button>
                  </>
                )}
              </div>

              <div className="mobile-drawer-footer">
                {user ? (
                  <button
                    type="button"
                    className="button button-outline button-full button-signout"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void signOut();
                    }}
                  >
                    <Icon name="logout" size={18} />
                    <span>Logout</span>
                  </button>
                ) : authStatus === "error" ? (
                  <div className="mobile-drawer-auth-buttons">
                    <button
                      type="button"
                      className="button button-outline button-full"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void refreshAuth();
                      }}
                    >
                      Retry Session Check
                    </button>
                    <Link
                      href="/login"
                      className="button button-primary button-full"
                      onClick={closeMenus}
                    >
                      Sign In
                    </Link>
                  </div>
                ) : (
                  <div className="mobile-drawer-auth-buttons">
                    <Link
                      href="/login"
                      className="button button-outline button-full"
                      onClick={closeMenus}
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/get-started"
                      className="button button-primary button-full"
                      onClick={closeMenus}
                    >
                      Get Started
                    </Link>
                  </div>
                )}
              </div>
            </nav>
          </div>
        )}

        {error && (
          <div className="feedback feedback-error" role="alert">
            <span>{error}</span>
            <button type="button" aria-label="Dismiss error" onClick={() => setError("")}>
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
        {notice && (
          <div className="feedback feedback-success" role="status">
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}>
              <Icon name="close" size={16} />
            </button>
          </div>
        )}

        {isClinicPortalRoute ? children : <main className="app-main">{children}</main>}

        {!isClinicPortalRoute && (
        <footer className={sfCx("sf-footer")}>
          <div className={sfCx("sf-container")}>
            <Link
              className="brand footer-brand"
              href={user?.role === "STAFF" ? "/staff/dashboard" : "/"}
              onClick={() => {
                if (user?.role === "STAFF") {
                  setStaffTab("overview");
                  setView("staff");
                } else {
                  setView("discover");
                }
                closeMenus();
              }}
            >
              <span className="brand-mark"><Icon name="heart" size={16} /></span>
              <span>careflow<span className="brand-period">.</span></span>
            </Link>

            <div className={sfCx("sf-right")}>
              <p className={sfCx("sf-copy")}>
                © {new Date().getFullYear()} CareFlow. All rights reserved.
              </p>
            </div>
          </div>
        </footer>
        )}

        {staffProfileOpen && user?.role === "STAFF" && (
          <Modal title="Staff Profile" onClose={() => setStaffProfileOpen(false)}>
            <div className={snCx("sn-profile-card")}>
              <div className={snCx("sn-profile-row")}>
                <span className={snCx("sn-profile-label")}>Full Name</span>
                <span className={snCx("sn-profile-val")}>{user.name}</span>
              </div>
              <div className={snCx("sn-profile-row")}>
                <span className={snCx("sn-profile-label")}>Email</span>
                <span className={snCx("sn-profile-val")}>{user.email}</span>
              </div>
              <div className={snCx("sn-profile-row")}>
                <span className={snCx("sn-profile-label")}>Phone</span>
                <span className={snCx("sn-profile-val")}>{user.phone || "Not provided"}</span>
              </div>
              <div className={snCx("sn-profile-row")}>
                <span className={snCx("sn-profile-label")}>Role</span>
                <span className={snCx("sn-profile-val")}>Clinic Staff</span>
              </div>
              {staffData?.clinic ? (
                <div className={snCx("sn-profile-row")}>
                  <span className={snCx("sn-profile-label")}>Assigned Clinic</span>
                  <span className={snCx("sn-profile-val")}>{staffData.clinic.name}</span>
                </div>
              ) : null}
            </div>
          </Modal>
        )}

        {authMode && (
          <Modal
            title={authMode === "login" ? "Welcome back" : "Join CareFlow"}
            onClose={() => {
              setAuthMode(null);
            }}
          >
            <p className="modal-intro">
              {authMode === "login"
                ? "Sign in to manage your visits and track your place in line."
                : "Create an account to book care and keep your visits together."}
            </p>
            <form className="form-stack" onSubmit={(event) => void submitAuth(event)}>
              {authMode === "register" && (
                <label className="form-field">
                  <span>Full name</span>
                  <input name="name" autoComplete="name" required minLength={2} placeholder="Your name" />
                </label>
              )}
              <label className="form-field">
                <span>Email address</span>
                <input name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
              </label>
              {authMode === "register" && (
                <label className="form-field">
                  <span>Phone number <small>(optional)</small></span>
                  <input name="phone" type="tel" autoComplete="tel" placeholder="+91 98765 43210" />
                </label>
              )}
              <label className="form-field">
                <span>Password</span>
                <input
                  name="password"
                  type="password"
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  required
                  minLength={authMode === "register" ? 8 : 1}
                  placeholder={authMode === "register" ? "At least 8 characters" : "Your password"}
                />
              </label>
              {authMode === "register" && (
                <>
                  <label className="form-field">
                    <span>I’m joining as</span>
                    <select
                      name="role"
                      value={registerRole}
                      onChange={(event) => setRegisterRole(event.target.value as "PATIENT" | "STAFF")}
                    >
                      <option value="PATIENT">A patient</option>
                      <option value="STAFF">Clinic staff</option>
                    </select>
                  </label>
                  {registerRole === "STAFF" && (
                    <div className="clinic-signup-fields">
                      <label className="form-field"><span>Clinic name</span><input name="clinicName" required /></label>
                      <label className="form-field"><span>Street address</span><input name="clinicAddress" required /></label>
                      <div className="form-row">
                        <label className="form-field"><span>City</span><input name="clinicCity" required /></label>
                        <label className="form-field"><span>Clinic phone</span><input name="clinicPhone" type="tel" required /></label>
                      </div>
                    </div>
                  )}
                </>
              )}
              {error && <p className="inline-error" role="alert">{error}</p>}
              <button className="button button-primary button-full" disabled={working}>
                {working ? "Please wait…" : authMode === "login" ? "Sign in" : "Create account"} <Icon name="arrow" size={17} />
              </button>
            </form>
            <p className="auth-switch">
              {authMode === "login" ? "New to CareFlow?" : "Already have an account?"}{" "}
              <button
                type="button"
                onClick={() => {
                  setError("");
                  setRegisterRole("PATIENT");
                  setAuthMode(authMode === "login" ? "register" : "login");
                }}
              >
                {authMode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>
          </Modal>
        )}
      </div>
    </CareFlowContext.Provider>
  );
}
