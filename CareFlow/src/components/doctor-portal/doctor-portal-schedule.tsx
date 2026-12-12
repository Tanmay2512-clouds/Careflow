"use client";

import { Doctor } from "@/lib/careflow-client";
import { makeCssHelper } from "@/components/doctor-portal/doctor-types";
import styles from "@/components/doctor-schedule.module.css";
import profileStyles from "@/components/doctor-profile.module.css";

const dsCx = makeCssHelper(styles as Record<string, string>);
const drpCx = makeCssHelper(profileStyles as Record<string, string>);

const WEEKDAYS_MON_FIRST: { dayOfWeek: number; label: string }[] = [
  { dayOfWeek: 1, label: "Monday" },
  { dayOfWeek: 2, label: "Tuesday" },
  { dayOfWeek: 3, label: "Wednesday" },
  { dayOfWeek: 4, label: "Thursday" },
  { dayOfWeek: 5, label: "Friday" },
  { dayOfWeek: 6, label: "Saturday" },
  { dayOfWeek: 0, label: "Sunday" },
];

export function DoctorPortalSchedule({ doctor }: { doctor: Doctor }) {
  const schedules = (doctor.schedules ?? []).filter((s) => s.isActive !== false);

  return (
    <section className={drpCx("drp-page")} aria-label="My Schedule">
      <div className={drpCx("drp-container")} style={{ maxWidth: 1100 }}>
        <header className={drpCx("drp-header")}>
          <h1 className={drpCx("drp-title")}>My Schedule</h1>
          <p className={drpCx("drp-subtitle")}>
            View your configured consultation hours and availability.
          </p>
        </header>

        <div className={dsCx("ds-card")}>
          <div className={dsCx("ds-head")}>
            <div>
              <h2 className={dsCx("ds-title")}>Weekly Consultation Hours</h2>
              <p className={dsCx("ds-desc")}>
                Schedule updates are managed by your clinic administrator.
              </p>
            </div>
          </div>

          <div className={dsCx("ds-list")}>
            {WEEKDAYS_MON_FIRST.map((wd) => {
              const dayBlocks = schedules
                .filter((s) => s.dayOfWeek === wd.dayOfWeek)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));

              return (
                <div key={wd.dayOfWeek} className={dsCx("ds-day-row")}>
                  <div className={dsCx("ds-day-toggle-col")}>
                    <span className={dsCx("ds-day-name")}>{wd.label}</span>
                  </div>
                  <div className={dsCx("ds-sessions-col")}>
                    {dayBlocks.length === 0 ? (
                      <p className={dsCx("ds-off-text")}>Non-working day</p>
                    ) : (
                      dayBlocks.map((block, idx) => (
                        <div key={`${wd.dayOfWeek}-${idx}`} className={dsCx("ds-session-row")}>
                          <span style={{ fontSize: 15, fontWeight: 500, color: "#0f172a" }}>
                            {block.startTime} – {block.endTime}
                          </span>
                          <span className={dsCx("ds-to-label")}>
                            ({block.slotMinutes} min slots)
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
