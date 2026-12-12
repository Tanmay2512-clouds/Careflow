"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  api,
  Appointment,
  Clinic,
  Doctor,
  formatDateTime,
  formatDay,
  formatTime,
  formatWait,
  QueueEntry,
  Schedule,
  StaffOverview,
  StaffTab,
  todayKey,
  User,
} from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { Icon, Modal, StatusPill } from "@/components/careflow-ui";

export default function CareFlowApp() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const staffQueryTab = searchParams.get("tab");
  const {
    user,
    view,
    staffTab,
    setStaffTab,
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
  } = useCareFlow();

  // Route staff users to /staff/dashboard or /staff/doctors unless explicitly viewing Clinic Information
  useEffect(() => {
    if (user?.role !== "STAFF") return;
    if (staffQueryTab === "clinic") {
      setStaffTab("clinic");
      return;
    }
    if (staffQueryTab === "doctors") {
      router.replace("/staff/doctors");
      return;
    }
    router.replace("/staff/dashboard");
  }, [user, staffQueryTab, setStaffTab, router]);

  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [loadingClinics, setLoadingClinics] = useState(true);
  const [clinicLoadError, setClinicLoadError] = useState("");

  const refreshClinics = useCallback(async (term = search, town = city) => {
    setLoadingClinics(true);
    try {
      const params = new URLSearchParams();
      if (term.trim()) params.set("q", term.trim());
      if (town.trim()) params.set("city", town.trim());
      const result = await api<{ clinics: Clinic[] }>(`/api/clinics${params.size ? `?${params}` : ""}`);
      setClinics(result.clinics);
      setClinicLoadError("");
    } catch (reason) {
      setClinicLoadError(reason instanceof Error ? reason.message : "Could not load clinics.");
    } finally {
      setLoadingClinics(false);
    }
  }, [search, city]);

  useEffect(() => {
    let active = true;
    api<{ clinics: Clinic[] }>("/api/clinics")
      .then((result) => {
        if (!active) return;
        setClinics(result.clinics);
        setClinicLoadError("");
      })
      .catch((reason: unknown) => {
        if (active) setClinicLoadError(reason instanceof Error ? reason.message : "Could not connect to CareFlow.");
      })
      .finally(() => {
        if (active) setLoadingClinics(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      {view === "discover" && (
        <>
          {/* Functional Hero Section with Clinic Search */}
          <section className="hero-section">
            <div className="hero-container">
              <div className="hero-badge">
                <span className="hero-badge-dot" />
                <span>Healthcare, simplified.</span>
              </div>
              <h1 className="hero-title">Find the right care, without the wait.</h1>
              <p className="hero-description">
                Find clinics, check doctor availability, book appointments, and manage your visits in one place.
              </p>

              {/* Primary Clinic Search Bar — connects to dedicated /find-care page */}
              <form
                className="hero-search-form"
                role="search"
                aria-label="Clinic search"
                onSubmit={(event) => {
                  event.preventDefault();
                  const params = new URLSearchParams();
                  if (search.trim()) params.set("q", search.trim());
                  if (city.trim()) params.set("location", city.trim());
                  router.push(params.size ? `/find-care?${params}` : "/find-care");
                }}
              >
                <div className="hero-search-fields">
                  <label className="hero-search-field">
                    <span className="search-field-icon"><Icon name="search" size={20} /></span>
                    <input
                      type="text"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Clinic name or specialty (e.g. Pediatrics)"
                      aria-label="Search by clinic or specialty"
                    />
                  </label>
                  <div className="hero-search-divider" aria-hidden="true" />
                  <label className="hero-search-field hero-search-location">
                    <span className="search-field-icon"><Icon name="pin" size={20} /></span>
                    <input
                      type="text"
                      value={city}
                      onChange={(event) => setCity(event.target.value)}
                      placeholder="City or location (e.g. Mumbai)"
                      aria-label="Search by city or location"
                    />
                  </label>
                </div>

                <div className="hero-search-actions">
                  {(search.trim() || city.trim()) && (
                    <button
                      type="button"
                      className="button button-outline hero-search-reset"
                      onClick={() => {
                        setSearch("");
                        setCity("");
                      }}
                      aria-label="Clear search filters"
                    >
                      <Icon name="close" size={16} />
                      <span>Clear</span>
                    </button>
                  )}
                  <button type="submit" className="button button-primary hero-search-submit">
                    <Icon name="search" size={18} />
                    <span>Find Care</span>
                  </button>
                </div>
              </form>

              {/* Trust & Process Guidance */}
              <div className="hero-trust-list" aria-label="CareFlow advantages">
                <span className="hero-trust-item"><Icon name="check" size={14} /> Trusted local clinics</span>
                <span className="hero-trust-sep" aria-hidden="true">·</span>
                <span className="hero-trust-item"><Icon name="check" size={14} /> Verified doctor hours</span>
                <span className="hero-trust-sep" aria-hidden="true">·</span>
                <span className="hero-trust-item"><Icon name="check" size={14} /> Live digital queue status</span>
              </div>
            </div>
          </section>

          {/* Clinic Discovery & Search Results */}
          <section className="discovery-section" id="clinics" aria-labelledby="discovery-heading">
            <div className="section-container">
              <div className="discovery-header">
                <div>
                  <h2 id="discovery-heading" className="section-title">Find a clinic</h2>
                  <p className="section-subtitle">Explore clinics and check available appointments.</p>
                </div>
                <div className="discovery-count">
                  {loadingClinics ? (
                    <span>Finding clinics…</span>
                  ) : (
                    <span>{clinics.length} {clinics.length === 1 ? "clinic" : "clinics"} available</span>
                  )}
                </div>
              </div>

              {loadingClinics ? (
                <div className="state-card state-loading" role="status">
                  <span className="spinner" aria-hidden="true" />
                  <p>Searching verified clinics…</p>
                </div>
              ) : clinicLoadError ? (
                <div className="state-card state-error" role="alert">
                  <div className="state-icon"><Icon name="clock" size={24} /></div>
                  <h3>Unable to load clinics</h3>
                  <p>{clinicLoadError}</p>
                  <button className="button button-outline" onClick={() => void refreshClinics("", "")}>
                    Try again
                  </button>
                </div>
              ) : clinics.length ? (
                <div className="clinic-grid">
                  {clinics.map((clinic) => (
                    <article className="clinic-card" key={clinic.id} aria-label={clinic.name}>
                      <div className="clinic-card-header">
                        <div className="clinic-title-row">
                          <h3 className="clinic-name">{clinic.name}</h3>
                          <span className={`status-pill ${clinic.isOpenNow ? "status-active" : "status-muted"}`}>
                            {clinic.isOpenNow ? "Open now" : "Closed now"}
                          </span>
                        </div>
                        <p className="clinic-location">
                          <Icon name="pin" size={16} />
                          <span>{clinic.address}, {clinic.city}</span>
                        </p>
                      </div>

                      <div className="clinic-card-body">
                        <p className="clinic-description">
                          {clinic.description || "Comprehensive outpatient care and consultation services."}
                        </p>

                        {clinic.specialties?.length > 0 && (
                          <div className="clinic-specialties" aria-label="Specialties">
                            {clinic.specialties.slice(0, 3).map((specialty) => (
                              <span className="specialty-badge" key={specialty}>{specialty}</span>
                            ))}
                          </div>
                        )}

                        <div className="clinic-meta-grid">
                          <div className="clinic-meta-item">
                            <Icon name="user" size={16} />
                            <span>{clinic.doctorCount ?? clinic.doctors?.length ?? 0} doctors</span>
                          </div>
                          <div className="clinic-meta-item">
                            <Icon name="clock" size={16} />
                            <span>{clinic.openingTime} – {clinic.closingTime}</span>
                          </div>
                          {typeof clinic.waitingCount === "number" && (
                            <div className="clinic-meta-item">
                              <Icon name="spark" size={16} />
                              <span>{clinic.waitingCount} waiting today</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="clinic-card-footer">
                        <Link
                          href={`/clinics/${clinic.id}`}
                          className="button button-primary clinic-book-button"
                          onClick={() => {
                            try {
                              window.sessionStorage.removeItem("careflow:findCareReturn");
                            } catch {
                              // Ignore sessionStorage failures
                            }
                          }}
                        >
                          <span>View Clinic</span>
                          <Icon name="arrow" size={16} />
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="state-card state-empty">
                  <div className="state-icon"><Icon name="search" size={24} /></div>
                  <h3>No clinics available</h3>
                  <p>There are currently no active clinics listed in the directory.</p>
                </div>
              )}
            </div>
          </section>

          {/* Appointment and Walk-in Options */}
          <section className="options-section" aria-labelledby="options-heading">
            <div className="section-container">
              <div className="section-header-center">
                <div className="section-eyebrow">PATIENT CARE OPTIONS</div>
                <h2 id="options-heading" className="section-title">Two simple ways to receive care</h2>
                <p className="section-subtitle">Choose the visit method that best fits your schedule and urgency.</p>
              </div>

              <div className="options-grid">
                <article className="option-card">
                  <div className="option-icon-box">
                    <Icon name="calendar" size={24} />
                  </div>
                  <h3 className="option-title">Book an appointment</h3>
                  <p className="option-description">
                    Choose a clinic, select an available doctor and book a convenient time.
                  </p>
                  <button
                    className="button button-outline option-action"
                    onClick={() => router.push("/find-care")}
                  >
                    <span>Find a clinic to book</span>
                    <Icon name="arrow" size={16} />
                  </button>
                </article>

                <article className="option-card">
                  <div className="option-icon-box">
                    <Icon name="clock" size={24} />
                  </div>
                  <h3 className="option-title">Join a walk-in queue</h3>
                  <p className="option-description">
                    Join an available clinic queue and track your token status.
                  </p>
                  <button
                    className="button button-outline option-action"
                    onClick={() => router.push("/find-care")}
                  >
                    <span>Explore walk-in clinics</span>
                    <Icon name="arrow" size={16} />
                  </button>
                </article>
              </div>
            </div>
          </section>

          {/* A Concise Explanation of How CareFlow Works */}
          <section className="how-section" aria-labelledby="how-heading">
            <div className="section-container">
              <div className="section-header-center">
                <div className="section-eyebrow">HOW IT WORKS</div>
                <h2 id="how-heading" className="section-title">Simple, transparent healthcare</h2>
                <p className="section-subtitle">Navigate your clinic visits without guesswork in three clear steps.</p>
              </div>

              <div className="how-steps-grid">
                <article className="how-step-card">
                  <div className="how-step-header">
                    <span className="how-step-icon"><Icon name="search" size={22} /></span>
                    <span className="how-step-num">01</span>
                  </div>
                  <h3 className="how-step-title">Find a clinic</h3>
                  <p className="how-step-text">
                    Search trusted local clinics by specialty, clinic name, or city to review doctor schedules and opening hours.
                  </p>
                </article>

                <article className="how-step-card">
                  <div className="how-step-header">
                    <span className="how-step-icon"><Icon name="calendar" size={22} /></span>
                    <span className="how-step-num">02</span>
                  </div>
                  <h3 className="how-step-title">Book an appointment or join a queue</h3>
                  <p className="how-step-text">
                    Reserve a scheduled consultation slot with your doctor or check into the walk-in queue with a digital token.
                  </p>
                </article>

                <article className="how-step-card">
                  <div className="how-step-header">
                    <span className="how-step-icon"><Icon name="user" size={22} /></span>
                    <span className="how-step-num">03</span>
                  </div>
                  <h3 className="how-step-title">Manage your visit</h3>
                  <p className="how-step-text">
                    Follow live waiting updates in real time, check in upon arrival, and meet your doctor with peace of mind.
                  </p>
                </article>
              </div>
            </div>
          </section>
        </>
      )}

      {view === "visits" && user?.role === "PATIENT" && (
        <PatientDashboard
          user={user}
          appointments={patientAppointments}
          queue={patientQueue}
          activeQueue={activeQueue}
          onCancel={(id) => void appointmentAction(id, "cancel")}
          onCheckin={(id) => void appointmentAction(id, "checkin")}
          onDiscover={() => router.push("/find-care")}
          busy={working}
        />
      )}

      {view === "staff" && user?.role === "STAFF" && (
        <StaffDashboard
          data={staffData}
          doctors={staffDoctors}
          day={staffDay}
          tab={staffTab}
          busy={working}
          onDay={setStaffDay}
          onTab={setStaffTab}
          onAction={(id, action) => void runQueueAction(id, action)}
          onRefresh={() => void refreshStaff()}
          onNotice={setNotice}
          onError={setError}
        />
      )}
    </>
  );
}

function PatientDashboard({
  user,
  appointments,
  queue,
  activeQueue,
  onCancel,
  onCheckin,
  onDiscover,
  busy,
}: {
  user: User;
  appointments: Appointment[];
  queue: QueueEntry[];
  activeQueue: QueueEntry[];
  onCancel: (id: string) => void;
  onCheckin: (id: string) => void;
  onDiscover: () => void;
  busy: boolean;
}) {
  const [tab, setTab] = useState<"upcoming" | "history">("upcoming");
  const appointmentsToShow = appointments.filter((appointment) =>
    tab === "upcoming" ? ["BOOKED", "CHECKED_IN"].includes(appointment.status) : !["BOOKED", "CHECKED_IN"].includes(appointment.status),
  );
  const liveQueue = activeQueue.filter((entry) => entry.status === "WAITING" || entry.status === "IN_CONSULTATION");
  return (
    <section className="dashboard-page patient-page">
      <div className="dashboard-welcome"><div><div className="eyebrow eyebrow-dark">YOUR CARE SPACE</div><h1>Hi, {user.name.split(" ")[0]}<span className="welcome-dot">.</span></h1><p>Your appointments and queue, all in one place.</p></div><button className="button button-primary" onClick={onDiscover}><Icon name="plus" size={17} /> Find a clinic</button></div>
      {liveQueue.length > 0 && <div className="live-queue-list">
        {liveQueue.map((entry) => (
          <article className="live-token-card" key={entry.id}>
            <div className="token-decoration"><span>TOKEN</span><strong>{entry.tokenCode}</strong><small>{entry.type === "WALK_IN" ? "Walk-in" : "Appointment"}</small></div>
            <div className="token-info"><span className="eyebrow eyebrow-dark">YOU’RE IN THE QUEUE</span><h2>{entry.clinic?.name ?? entry.doctorName}</h2><p>{entry.doctorName} · {entry.specialty}</p><div className="queue-progress"><span className="queue-progress-dot" />{entry.status === "IN_CONSULTATION" ? "You’re with the doctor now" : `Position ${entry.position} · ${formatWait(entry.estimatedWaitMinutes)}`}</div></div>
            <div className="token-wait"><span>ESTIMATED WAIT</span><strong>{entry.status === "IN_CONSULTATION" ? "Now" : `${entry.estimatedWaitMinutes} min`}</strong><small>Updates automatically</small></div>
          </article>
        ))}
      </div>}
      <div className="dashboard-content-card">
        <div className="dashboard-card-heading"><div><h2>Your appointments</h2><p>Keep track of what’s coming up.</p></div><div className="segmented-control"><button className={tab === "upcoming" ? "segment-active" : ""} onClick={() => setTab("upcoming")}>Upcoming</button><button className={tab === "history" ? "segment-active" : ""} onClick={() => setTab("history")}>Past visits</button></div></div>
        {appointmentsToShow.length ? <div className="appointment-list">
          {appointmentsToShow.map((appointment) => {
            const queueEntry = appointment.queueEntries?.[0];
            const canCheckin = appointment.status === "BOOKED" && appointment.day === todayKey();
            return <article className="appointment-row" key={appointment.id}>
              <div className="appointment-date"><strong>{new Date(appointment.dateTime).toLocaleDateString(undefined, { day: "2-digit" })}</strong><span>{new Date(appointment.dateTime).toLocaleDateString(undefined, { month: "short" })}</span></div>
              <div className="appointment-main"><div className="appointment-title"><h3>{appointment.clinic.name}</h3><StatusPill status={appointment.status} /></div><p>{appointment.doctor.name} · {appointment.doctor.specialty}</p><p className="appointment-time"><Icon name="clock" size={14} />{formatDateTime(appointment.dateTime)}</p></div>
              <div className="appointment-actions">
                {queueEntry && <span className="appointment-token">Token {queueEntry.tokenCode}</span>}
                {canCheckin && <button className="button button-primary button-small" disabled={busy} onClick={() => onCheckin(appointment.id)}>Check in</button>}
                {["BOOKED", "CHECKED_IN"].includes(appointment.status) && <button className="button button-text button-small danger-text" disabled={busy} onClick={() => onCancel(appointment.id)}>Cancel</button>}
              </div>
            </article>;
          })}
        </div> : <div className="empty-state compact-empty"><span className="empty-icon"><Icon name={tab === "upcoming" ? "calendar" : "check"} size={22} /></span><h3>{tab === "upcoming" ? "Nothing booked yet" : "No past visits"}</h3><p>{tab === "upcoming" ? "Find a clinic and book a time that works for you." : "Completed or cancelled visits will show up here."}</p>{tab === "upcoming" && <button className="button button-outline" onClick={onDiscover}>Explore clinics <Icon name="arrow" size={16} /></button>}</div>}
      </div>
      {queue.filter((entry) => !["WAITING", "IN_CONSULTATION"].includes(entry.status)).length > 0 && <div className="dashboard-content-card completed-queue"><div className="dashboard-card-heading"><div><h2>Recent queue visits</h2><p>Your previous walk-in and check-in tokens.</p></div></div>{queue.filter((entry) => !["WAITING", "IN_CONSULTATION"].includes(entry.status)).slice(0, 5).map((entry) => <div className="simple-row" key={entry.id}><div><strong>{entry.clinic?.name ?? entry.doctorName}</strong><span>{entry.tokenCode} · {entry.doctorName}</span></div><StatusPill status={entry.status} /></div>)}</div>}
    </section>
  );
}

function StaffDashboard({
  data,
  doctors,
  day,
  tab,
  busy,
  onDay,
  onTab,
  onAction,
  onRefresh,
  onNotice,
  onError,
}: {
  data: StaffOverview | null;
  doctors: Doctor[];
  day: string;
  tab: StaffTab;
  busy: boolean;
  onDay: (day: string) => void;
  onTab: (tab: StaffTab) => void;
  onAction: (id: string, action: "START" | "COMPLETE" | "CANCEL" | "NO_SHOW") => void;
  onRefresh: () => void;
  onNotice: (notice: string) => void;
  onError: (error: string) => void;
}) {
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [doctorModal, setDoctorModal] = useState<Doctor | "new" | null>(null);
  const [clinicEditing, setClinicEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const stats = data?.stats;
  const queueEntries = data?.queue.entries ?? [];
  return (
    <section className="dashboard-page staff-page">
      <div className="dashboard-welcome staff-welcome"><div><div className="eyebrow eyebrow-dark">CLINIC OPERATIONS</div><h1>{data?.clinic.name ?? "Clinic dashboard"}<span className="welcome-dot">.</span></h1><p>Good care starts with a well-run day.</p></div><div className="staff-date-tools"><label className="date-picker"><Icon name="calendar" size={17} /><input type="date" value={day} onChange={(event) => onDay(event.target.value)} /></label><button className="button button-primary" onClick={() => setWalkInOpen(true)}><Icon name="plus" size={17} /> Add walk-in</button></div></div>
      <div className="staff-tabs">{(["overview", "queue", "appointments", "doctors", "clinic"] as const).map((item) => <button key={item} className={tab === item ? "staff-tab staff-tab-active" : "staff-tab"} onClick={() => onTab(item)}>{item === "overview" ? "Overview" : item === "queue" ? "Patient queue" : item === "appointments" ? "Appointments" : item === "doctors" ? "Doctors & hours" : "Clinic details"}</button>)}</div>
      {!data ? <div className="empty-state"><span className="spinner" /> Loading clinic dashboard…</div> : <>
        {tab === "overview" && <>
          <div className="stats-grid">
            <StatCard label="Today’s appointments" value={stats?.appointments ?? 0} icon="calendar" hint={`${stats?.booked ?? 0} still booked`} />
            <StatCard label="Waiting now" value={stats?.waiting ?? 0} icon="clock" hint={`${stats?.inConsultation ?? 0} in consultation`} />
            <StatCard label="Walk-ins today" value={stats?.walkIns ?? 0} icon="user" hint={`${stats?.completed ?? 0} visits completed`} />
            <StatCard label="Avg. consultation" value={stats?.avgConsultMinutes ? `${stats.avgConsultMinutes}m` : "—"} icon="spark" hint="Based on completed visits" />
          </div>
          <div className="staff-columns">
            <div className="dashboard-content-card staff-panel"><div className="dashboard-card-heading"><div><h2>Live patient queue</h2><p>{formatDay(day)}</p></div><button className="button button-text button-small" onClick={() => onTab("queue")}>View all <Icon name="arrow" size={15} /></button></div><QueueList entries={queueEntries.filter((entry) => ["WAITING", "IN_CONSULTATION"].includes(entry.status)).slice(0, 5)} busy={busy} onAction={onAction} /></div>
            <div className="dashboard-content-card staff-panel"><div className="dashboard-card-heading"><div><h2>Appointments</h2><p>Booked and checked-in visits</p></div><button className="button button-text button-small" onClick={() => onTab("appointments")}>View all <Icon name="arrow" size={15} /></button></div><AppointmentList appointments={data.appointments.slice(0, 5)} busy={busy} onCheckin={(id) => onActionForAppointment(id, data, onError, onNotice, onRefresh)} /></div>
          </div>
        </>}
        {tab === "queue" && <div className="dashboard-content-card"><div className="dashboard-card-heading"><div><h2>Patient queue</h2><p>{formatDay(day)} · {queueEntries.length} tokens issued</p></div><button className="button button-outline button-small" onClick={onRefresh}>Refresh</button></div><QueueList entries={queueEntries} busy={busy} onAction={onAction} /></div>}
        {tab === "appointments" && <div className="dashboard-content-card"><div className="dashboard-card-heading"><div><h2>Appointments</h2><p>{formatDay(day)} · {data.appointments.length} booked and scheduled visits</p></div><button className="button button-outline button-small" onClick={onRefresh}>Refresh</button></div><AppointmentList appointments={data.appointments} busy={busy} onCheckin={(id) => onActionForAppointment(id, data, onError, onNotice, onRefresh)} /></div>}
        {tab === "doctors" && <div className="dashboard-content-card"><div className="dashboard-card-heading"><div><h2>Doctors & hours</h2><p>Manage your clinic’s doctors and weekly availability.</p></div><button className="button button-primary button-small" onClick={() => setDoctorModal("new")}><Icon name="plus" size={16} /> Add doctor</button></div>{doctors.length ? <div className="doctor-admin-list">{doctors.map((doctor) => <article className="doctor-admin-row" key={doctor.id}><div className="doctor-admin-avatar">{doctor.name.replace(/^Dr\.\s*/i, "").split(" ").map((word) => word[0]).slice(0, 2).join("")}</div><div className="doctor-admin-info"><div className="appointment-title"><h3>{doctor.name}</h3><StatusPill status={doctor.isActive === false ? "CANCELLED" : "ACTIVE"} /></div><p>{doctor.specialty} · {doctor.avgConsultMinutes} min appointments</p><p className="doctor-schedule-preview">{(doctor.schedules ?? []).filter((schedule) => schedule.isActive).length} availability blocks per week</p></div><button className="button button-outline button-small" onClick={() => setDoctorModal(doctor)}>Edit schedule</button></article>)}</div> : <div className="empty-state compact-empty"><h3>No doctors added</h3><p>Add a doctor to enable appointment booking and walk-in registration.</p></div>}</div>}
        {tab === "clinic" && <ClinicSettings clinic={data.clinic} onSaved={() => { onRefresh(); onNotice("Clinic details saved."); }} onError={onError} editing={clinicEditing} setEditing={setClinicEditing} saving={saving} setSaving={setSaving} />}
      </>}
      {walkInOpen && <WalkInModal doctors={doctors.filter((doctor) => doctor.isActive !== false)} onClose={() => setWalkInOpen(false)} onError={onError} onSaved={(token) => { setWalkInOpen(false); onRefresh(); onNotice(`Walk-in registered. Token ${token}.`); }} />}
      {doctorModal && <DoctorModal doctor={doctorModal === "new" ? null : doctorModal} onClose={() => setDoctorModal(null)} onError={onError} onSaved={() => { setDoctorModal(null); onRefresh(); onNotice(doctorModal === "new" ? "Doctor added." : "Doctor details updated."); }} />}
    </section>
  );
}

async function onActionForAppointment(id: string, data: StaffOverview, onError: (error: string) => void, onNotice: (notice: string) => void, onRefresh: () => void) {
  const appointment = data.appointments.find((item) => item.id === id);
  if (!appointment) return;
  try {
    const result = await api<{ entry: QueueEntry }>(`/api/appointments/${id}/checkin`, { method: "POST" });
    onNotice(`Patient checked in with token ${result.entry.tokenCode}.`);
    onRefresh();
  } catch (reason) {
    onError(reason instanceof Error ? reason.message : "Could not check in patient.");
  }
}

function StatCard({ label, value, icon, hint }: { label: string; value: number | string; icon: "calendar" | "clock" | "user" | "spark"; hint: string }) {
  return <article className="stat-card"><span className="stat-icon"><Icon name={icon} size={19} /></span><span className="stat-label">{label}</span><strong>{value}</strong><small>{hint}</small></article>;
}

function QueueList({ entries, busy, onAction }: { entries: QueueEntry[]; busy: boolean; onAction: (id: string, action: "START" | "COMPLETE" | "CANCEL" | "NO_SHOW") => void }) {
  if (!entries.length) return <div className="empty-queue"><span className="empty-icon"><Icon name="check" size={20} /></span><strong>All clear</strong><span>There are no patients in the queue.</span></div>;
  return <div className="queue-table">
    {entries.map((entry) => <article className="queue-row" key={entry.id}>
      <div className="queue-number">{entry.tokenNumber.toString().padStart(2, "0")}</div>
      <div className="queue-patient"><strong>{entry.patientName}</strong><span>{entry.doctorName} · {entry.type === "WALK_IN" ? "Walk-in" : "Appointment"}</span></div>
      <div className="queue-wait">{entry.status === "WAITING" ? `#${entry.position} · ${formatWait(entry.estimatedWaitMinutes)}` : entry.status === "IN_CONSULTATION" ? "In consultation" : "Queue closed"}</div>
      <StatusPill status={entry.status} />
      <div className="queue-actions">{entry.status === "WAITING" && <><button className="button button-primary button-small" disabled={busy} onClick={() => onAction(entry.id, "START")}>Call in</button><button className="button button-text button-small" disabled={busy} onClick={() => onAction(entry.id, "NO_SHOW")}>No-show</button></>}{entry.status === "IN_CONSULTATION" && <button className="button button-primary button-small" disabled={busy} onClick={() => onAction(entry.id, "COMPLETE")}>Complete</button>}</div>
    </article>)}
  </div>;
}

function AppointmentList({ appointments, busy, onCheckin }: { appointments: Appointment[]; busy: boolean; onCheckin: (id: string) => void }) {
  if (!appointments.length) return <div className="empty-queue"><span className="empty-icon"><Icon name="calendar" size={20} /></span><strong>No appointments yet</strong><span>Visits booked for this day appear here.</span></div>;
  return <div className="staff-appointment-list">{appointments.map((appointment) => <article className="staff-appointment-row" key={appointment.id}><div className="mini-time">{formatTime(appointment.dateTime)}</div><div className="staff-appointment-main"><strong>{appointment.patient?.name ?? "Patient"}</strong><span>{appointment.doctor.name}</span></div>{appointment.status === "BOOKED" && appointment.day === todayKey() ? <button className="button button-outline button-small" disabled={busy} onClick={() => onCheckin(appointment.id)}>Check in</button> : <StatusPill status={appointment.status} />}</article>)}</div>;
}

function WalkInModal({ doctors, onClose, onError, onSaved }: { doctors: Doctor[]; onClose: () => void; onError: (error: string) => void; onSaved: (token: string) => void }) {
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const result = await api<{ entry: QueueEntry }>("/api/queue", { method: "POST", body: JSON.stringify({ doctorId: form.get("doctorId"), patientName: form.get("patientName"), patientPhone: form.get("patientPhone") }) });
      onSaved(result.entry.tokenCode);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not register the walk-in.");
    } finally {
      setSaving(false);
    }
  }
  return <Modal title="Register a walk-in" onClose={onClose}><p className="modal-intro">Add a patient to today’s queue and issue a digital token.</p>{doctors.length ? <form className="form-stack" onSubmit={(event) => void submit(event)}><label className="form-field"><span>Patient name</span><input name="patientName" required minLength={2} /></label><label className="form-field"><span>Patient phone <small>(optional)</small></span><input name="patientPhone" type="tel" /></label><label className="form-field"><span>Doctor</span><select name="doctorId" required defaultValue=""><option value="" disabled>Choose a doctor</option>{doctors.map((doctor) => <option value={doctor.id} key={doctor.id}>{doctor.name} · {doctor.specialty}</option>)}</select></label><button className="button button-primary button-full" disabled={saving}>{saving ? "Registering…" : "Issue token"} <Icon name="arrow" size={17} /></button></form> : <div className="empty-state compact-empty"><p>Add an active doctor before registering walk-ins.</p></div>}</Modal>;
}

function ClinicSettings({ clinic, onSaved, onError, editing, setEditing, saving, setSaving }: { clinic: Clinic; onSaved: () => void; onError: (error: string) => void; editing: boolean; setEditing: (value: boolean) => void; saving: boolean; setSaving: (value: boolean) => void }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: form.get("name"),
      description: form.get("description"),
      address: form.get("address"),
      city: form.get("city"),
      phone: form.get("phone"),
      email: form.get("email"),
      openingTime: form.get("openingTime"),
      closingTime: form.get("closingTime"),
      specialties: String(form.get("specialties") ?? "").split(",").map((value) => value.trim()).filter(Boolean),
    };
    setSaving(true);
    try {
      await api("/api/staff/clinic", { method: "PATCH", body: JSON.stringify(input) });
      setEditing(false);
      onSaved();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not save clinic details.");
    } finally {
      setSaving(false);
    }
  }
  return <div className="dashboard-content-card"><div className="dashboard-card-heading"><div><h2>Clinic details</h2><p>Update how patients find and contact your clinic.</p></div><button className="button button-outline button-small" onClick={() => setEditing(!editing)}>{editing ? "Cancel" : "Edit details"}</button></div>{editing ? <form className="form-stack clinic-settings-form" onSubmit={(event) => void submit(event)}><div className="form-row"><label className="form-field"><span>Clinic name</span><input name="name" defaultValue={clinic.name} required /></label><label className="form-field"><span>City</span><input name="city" defaultValue={clinic.city} required /></label></div><label className="form-field"><span>Street address</span><input name="address" defaultValue={clinic.address} required /></label><label className="form-field"><span>Description</span><textarea name="description" rows={3} defaultValue={clinic.description ?? ""} /></label><div className="form-row"><label className="form-field"><span>Phone</span><input name="phone" type="tel" defaultValue={clinic.phone} required /></label><label className="form-field"><span>Email</span><input name="email" type="email" defaultValue={clinic.email ?? ""} /></label></div><div className="form-row"><label className="form-field"><span>Opens</span><input name="openingTime" type="time" defaultValue={clinic.openingTime} required /></label><label className="form-field"><span>Closes</span><input name="closingTime" type="time" defaultValue={clinic.closingTime} required /></label></div><label className="form-field"><span>Specialties <small>Separate with commas</small></span><input name="specialties" defaultValue={clinic.specialties.join(", ")} /></label><button className="button button-primary form-submit" disabled={saving}>{saving ? "Saving…" : "Save clinic details"}</button></form> : <div className="clinic-details-grid"><div><span>Address</span><strong>{clinic.address}, {clinic.city}</strong></div><div><span>Phone</span><strong>{clinic.phone}</strong></div><div><span>Email</span><strong>{clinic.email || "Not set"}</strong></div><div><span>Opening hours</span><strong>{clinic.openingTime} – {clinic.closingTime}</strong></div><div className="clinic-specialty-detail"><span>Specialties</span><div className="specialty-list">{clinic.specialties.map((specialty) => <span className="specialty-tag" key={specialty}>{specialty}</span>)}</div></div></div>}</div>;
}

function DoctorModal({ doctor, onClose, onError, onSaved }: { doctor: Doctor | null; onClose: () => void; onError: (error: string) => void; onSaved: () => void }) {
  const [saving, setSaving] = useState(false);
  const [schedules, setSchedules] = useState<Schedule[]>(doctor?.schedules?.map(({ dayOfWeek, startTime, endTime, slotMinutes, isActive }) => ({ dayOfWeek, startTime, endTime, slotMinutes, isActive })) ?? [
    { dayOfWeek: 1, startTime: "09:00", endTime: "17:00", slotMinutes: 15, isActive: true },
    { dayOfWeek: 2, startTime: "09:00", endTime: "17:00", slotMinutes: 15, isActive: true },
    { dayOfWeek: 3, startTime: "09:00", endTime: "17:00", slotMinutes: 15, isActive: true },
    { dayOfWeek: 4, startTime: "09:00", endTime: "17:00", slotMinutes: 15, isActive: true },
    { dayOfWeek: 5, startTime: "09:00", endTime: "17:00", slotMinutes: 15, isActive: true },
  ]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: form.get("name"),
      specialty: form.get("specialty"),
      qualification: form.get("qualification"),
      bio: form.get("bio"),
      avgConsultMinutes: Number(form.get("avgConsultMinutes")),
      isActive: form.get("isActive") === "on",
      schedules: schedules.map((schedule) => ({
        dayOfWeek: schedule.dayOfWeek,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        slotMinutes: schedule.slotMinutes,
        isActive: schedule.isActive,
      })),
    };
    setSaving(true);
    try {
      await api(doctor ? `/api/staff/doctors/${doctor.id}` : "/api/staff/doctors", { method: doctor ? "PATCH" : "POST", body: JSON.stringify(input) });
      onSaved();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not save doctor.");
    } finally {
      setSaving(false);
    }
  }
  const dayLabels = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return <Modal title={doctor ? "Edit doctor & schedule" : "Add a doctor"} onClose={onClose} wide><form className="form-stack doctor-form" onSubmit={(event) => void submit(event)}><div className="form-row"><label className="form-field"><span>Doctor’s name</span><input name="name" defaultValue={doctor?.name} required minLength={2} placeholder="Dr. Asha Mehta" /></label><label className="form-field"><span>Specialty</span><input name="specialty" defaultValue={doctor?.specialty} required minLength={2} placeholder="General medicine" /></label></div><div className="form-row"><label className="form-field"><span>Qualifications <small>(optional)</small></span><input name="qualification" defaultValue={doctor?.qualification ?? ""} /></label><label className="form-field"><span>Average consultation (minutes)</span><input name="avgConsultMinutes" type="number" min={5} max={120} defaultValue={doctor?.avgConsultMinutes ?? 10} required /></label></div><label className="form-field"><span>About <small>(optional)</small></span><textarea name="bio" rows={2} defaultValue={doctor?.bio ?? ""} /></label><div className="schedule-editor"><div className="schedule-heading"><div><strong>Weekly availability</strong><span>Add one or more time blocks for each day.</span></div><button type="button" className="button button-outline button-small" onClick={() => setSchedules([...schedules, { dayOfWeek: 1, startTime: "09:00", endTime: "17:00", slotMinutes: 15, isActive: true }])}><Icon name="plus" size={15} /> Add hours</button></div>{schedules.length ? schedules.map((schedule, index) => <div className="schedule-row" key={`${schedule.dayOfWeek}-${index}`}><select aria-label="Schedule day" value={schedule.dayOfWeek} onChange={(event) => setSchedules(schedules.map((item, current) => current === index ? { ...item, dayOfWeek: Number(event.target.value) } : item))}>{dayLabels.map((label, dayIndex) => <option key={label} value={dayIndex}>{label}</option>)}</select><input aria-label="Start time" type="time" value={schedule.startTime} onChange={(event) => setSchedules(schedules.map((item, current) => current === index ? { ...item, startTime: event.target.value } : item))} /><span>to</span><input aria-label="End time" type="time" value={schedule.endTime} onChange={(event) => setSchedules(schedules.map((item, current) => current === index ? { ...item, endTime: event.target.value } : item))} /><select aria-label="Appointment duration" value={schedule.slotMinutes} onChange={(event) => setSchedules(schedules.map((item, current) => current === index ? { ...item, slotMinutes: Number(event.target.value) } : item))}><option value={10}>10 min</option><option value={15}>15 min</option><option value={20}>20 min</option><option value={30}>30 min</option><option value={45}>45 min</option><option value={60}>60 min</option></select><button type="button" className="icon-button remove-schedule" aria-label={`Remove ${dayLabels[schedule.dayOfWeek]} schedule`} onClick={() => setSchedules(schedules.filter((_, current) => current !== index))}><Icon name="close" size={17} /></button></div>) : <p className="no-schedules">No availability yet. Add hours when this doctor is ready to see patients.</p>}</div>{doctor && <label className="active-toggle"><input type="checkbox" name="isActive" defaultChecked={doctor.isActive !== false} /><span>Doctor is accepting appointments</span></label>}{!doctor && <input type="hidden" name="isActive" value="on" />}<button className="button button-primary form-submit" disabled={saving}>{saving ? "Saving…" : doctor ? "Save doctor & hours" : "Add doctor"} <Icon name="arrow" size={16} /></button></form></Modal>;
}
