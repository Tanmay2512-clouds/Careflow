"use client";

import { useMemo, useState } from "react";
import { Schedule } from "@/lib/careflow-client";
import { Icon } from "@/components/careflow-ui";
import { dlCx } from "@/components/doctor-helpers";
import styles from "@/components/doctor-schedule.module.css";

function dsCx(name: string): string {
  const mapped = (styles as Record<string, string> | undefined)?.[name];
  return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
}

const WEEKDAYS_MON_FIRST: { dayOfWeek: number; label: string }[] = [
  { dayOfWeek: 1, label: "Monday" },
  { dayOfWeek: 2, label: "Tuesday" },
  { dayOfWeek: 3, label: "Wednesday" },
  { dayOfWeek: 4, label: "Thursday" },
  { dayOfWeek: 5, label: "Friday" },
  { dayOfWeek: 6, label: "Saturday" },
  { dayOfWeek: 0, label: "Sunday" },
];

type DaySession = {
  startTime: string;
  endTime: string;
  slotMinutes: number;
};

type WeeklyScheduleState = Record<number, { enabled: boolean; sessions: DaySession[] }>;

function buildWeeklyState(schedules: Schedule[] | undefined, defaultSlotMinutes: number): WeeklyScheduleState {
  const state: WeeklyScheduleState = {};
  for (const wd of WEEKDAYS_MON_FIRST) {
    state[wd.dayOfWeek] = { enabled: false, sessions: [] };
  }

  for (const s of schedules ?? []) {
    if (!state[s.dayOfWeek]) continue;
    if (s.isActive !== false) {
      state[s.dayOfWeek].enabled = true;
      state[s.dayOfWeek].sessions.push({
        startTime: s.startTime,
        endTime: s.endTime,
        slotMinutes: s.slotMinutes || defaultSlotMinutes || 15,
      });
    }
  }

  for (const wd of WEEKDAYS_MON_FIRST) {
    state[wd.dayOfWeek].sessions.sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  return state;
}

export function validateWeeklySchedule(state: WeeklyScheduleState): string | null {
  let totalBlocks = 0;

  for (const wd of WEEKDAYS_MON_FIRST) {
    const day = state[wd.dayOfWeek];
    if (!day.enabled) continue;
    if (day.sessions.length === 0) {
      return `${wd.label}: add at least one consultation session or disable consultations for this day.`;
    }

    const sorted = [...day.sessions].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let i = 0; i < sorted.length; i += 1) {
      const curr = sorted[i];
      totalBlocks += 1;

      if (!/^\d{2}:\d{2}$/.test(curr.startTime) || !/^\d{2}:\d{2}$/.test(curr.endTime)) {
        return `${wd.label}: enter valid start and end times.`;
      }
      if (curr.startTime >= curr.endTime) {
        return `${wd.label}: end time (${curr.endTime}) must be after start time (${curr.startTime}).`;
      }
      if (!Number.isInteger(curr.slotMinutes) || curr.slotMinutes < 5 || curr.slotMinutes > 120) {
        return `${wd.label}: appointment duration must be between 5 and 120 minutes.`;
      }
      if (i > 0) {
        const prev = sorted[i - 1];
        if (curr.startTime === prev.startTime) {
          return `${wd.label}: duplicate start time (${curr.startTime}) is not allowed.`;
        }
        if (curr.startTime < prev.endTime) {
          return `${wd.label}: session ${curr.startTime}–${curr.endTime} overlaps with ${prev.startTime}–${prev.endTime}.`;
        }
      }
    }
  }

  if (totalBlocks > 21) {
    return `You can configure at most 21 weekly consultation sessions (currently ${totalBlocks}).`;
  }

  return null;
}

export function serializeWeeklySchedule(state: WeeklyScheduleState): Schedule[] {
  const output: Schedule[] = [];
  for (const wd of WEEKDAYS_MON_FIRST) {
    const day = state[wd.dayOfWeek];
    if (!day.enabled) continue;
    const sorted = [...day.sessions].sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (const s of sorted) {
      output.push({
        dayOfWeek: wd.dayOfWeek,
        startTime: s.startTime,
        endTime: s.endTime,
        slotMinutes: s.slotMinutes,
        isActive: true,
      });
    }
  }
  return output;
}

export function DoctorScheduleEditor({
  initialSchedules,
  defaultSlotMinutes,
  hasActiveAppointmentsToday,
  saving,
  saveError,
  saveSuccess,
  onSave,
}: {
  initialSchedules?: Schedule[];
  defaultSlotMinutes: number;
  hasActiveAppointmentsToday?: boolean;
  saving: boolean;
  saveError: string;
  saveSuccess: string;
  onSave: (schedules: Schedule[]) => Promise<void> | void;
}) {
  const initialState = useMemo(
    () => buildWeeklyState(initialSchedules, defaultSlotMinutes),
    [initialSchedules, defaultSlotMinutes],
  );

  const [weekly, setWeekly] = useState<WeeklyScheduleState>(initialState);
  const [dirty, setDirty] = useState(false);
  const [validationError, setValidationError] = useState("");

  const totalBlocks = useMemo(
    () =>
      WEEKDAYS_MON_FIRST.reduce(
        (sum, wd) => sum + (weekly[wd.dayOfWeek].enabled ? weekly[wd.dayOfWeek].sessions.length : 0),
        0,
      ),
    [weekly],
  );

  const handleToggleDay = (dayOfWeek: number) => {
    setValidationError("");
    setDirty(true);
    setWeekly((prev) => {
      const curr = prev[dayOfWeek];
      if (!curr.enabled) {
        return {
          ...prev,
          [dayOfWeek]: {
            enabled: true,
            sessions:
              curr.sessions.length > 0
                ? curr.sessions
                : [
                    {
                      startTime: "09:00",
                      endTime: "17:00",
                      slotMinutes: Math.min(120, Math.max(5, defaultSlotMinutes || 15)),
                    },
                  ],
          },
        };
      }
      return {
        ...prev,
        [dayOfWeek]: { ...curr, enabled: false },
      };
    });
  };

  const handleSessionChange = (
    dayOfWeek: number,
    index: number,
    patch: Partial<DaySession>,
  ) => {
    setValidationError("");
    setDirty(true);
    setWeekly((prev) => ({
      ...prev,
      [dayOfWeek]: {
        ...prev[dayOfWeek],
        sessions: prev[dayOfWeek].sessions.map((item, idx) =>
          idx === index ? { ...item, ...patch } : item,
        ),
      },
    }));
  };

  const handleAddSession = (dayOfWeek: number) => {
    if (totalBlocks >= 21) {
      setValidationError("Maximum of 21 weekly consultation sessions reached.");
      return;
    }
    setValidationError("");
    setDirty(true);
    setWeekly((prev) => {
      const existing = prev[dayOfWeek].sessions;
      const last = existing[existing.length - 1];
      const nextStart = last && last.endTime < "17:00" ? "14:00" : "18:00";
      const nextEnd = nextStart === "14:00" ? "18:00" : "20:00";
      return {
        ...prev,
        [dayOfWeek]: {
          enabled: true,
          sessions: [
            ...existing,
            {
              startTime: nextStart,
              endTime: nextEnd,
              slotMinutes: last?.slotMinutes || defaultSlotMinutes || 15,
            },
          ],
        },
      };
    });
  };

  const handleRemoveSession = (dayOfWeek: number, index: number) => {
    setValidationError("");
    setDirty(true);
    setWeekly((prev) => {
      const remaining = prev[dayOfWeek].sessions.filter((_, idx) => idx !== index);
      return {
        ...prev,
        [dayOfWeek]: {
          enabled: remaining.length > 0,
          sessions: remaining,
        },
      };
    });
  };

  const handleCopyMondayToWeekdays = () => {
    const monday = weekly[1];
    if (!monday.enabled || monday.sessions.length === 0) {
      setValidationError("Enable Monday with at least one session before copying to Tuesday–Friday.");
      return;
    }
    setValidationError("");
    setDirty(true);
    setWeekly((prev) => {
      const next = { ...prev };
      for (const dow of [2, 3, 4, 5]) {
        next[dow] = {
          enabled: true,
          sessions: monday.sessions.map((s) => ({ ...s })),
        };
      }
      return next;
    });
  };

  const handleDiscard = () => {
    setWeekly(initialState);
    setDirty(false);
    setValidationError("");
  };

  const handleSaveClick = async () => {
    if (saving) return;
    const err = validateWeeklySchedule(weekly);
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError("");
    await onSave(serializeWeeklySchedule(weekly));
    setDirty(false);
  };

  return (
    <div className={dsCx("ds-card")}>
      <div className={dsCx("ds-head")}>
        <div>
          <h2 className={dsCx("ds-title")}>Weekly Consultation Schedule</h2>
          <p className={dsCx("ds-desc")}>
            Configure active working days, consultation sessions, and appointment slot durations.
          </p>
        </div>

        <div className={dsCx("ds-helper-bar")}>
          <button
            type="button"
            className={dsCx("ds-icon-btn")}
            disabled={saving || !weekly[1].enabled || weekly[1].sessions.length === 0}
            onClick={handleCopyMondayToWeekdays}
          >
            Copy Monday to Tue–Fri
          </button>
        </div>
      </div>

      {hasActiveAppointmentsToday ? (
        <div className={dsCx("ds-banner-warn")} role="status" style={{ marginTop: 0, marginBottom: 16 }}>
          <p>
            This doctor has scheduled appointments today. Saving schedule changes updates future
            slot availability and does not cancel already booked appointments.
          </p>
        </div>
      ) : null}

      <div className={dsCx("ds-list")}>
        {WEEKDAYS_MON_FIRST.map((wd) => {
          const day = weekly[wd.dayOfWeek];
          return (
            <div key={wd.dayOfWeek} className={dsCx("ds-day-row")}>
              <label className={dsCx("ds-day-toggle-col")}>
                <input
                  type="checkbox"
                  className={dsCx("ds-day-checkbox")}
                  checked={day.enabled}
                  disabled={saving}
                  onChange={() => handleToggleDay(wd.dayOfWeek)}
                />
                <span className={dsCx("ds-day-name")}>{wd.label}</span>
              </label>

              <div className={dsCx("ds-sessions-col")}>
                {!day.enabled ? (
                  <p className={dsCx("ds-off-text")}>Non-working day</p>
                ) : (
                  day.sessions.map((session, idx) => (
                    <div key={`${wd.dayOfWeek}-${idx}`} className={dsCx("ds-session-row")}>
                      <input
                        type="time"
                        aria-label={`${wd.label} session ${idx + 1} start time`}
                        className={dsCx("ds-time-input")}
                        value={session.startTime}
                        disabled={saving}
                        onChange={(e) =>
                          handleSessionChange(wd.dayOfWeek, idx, { startTime: e.target.value })
                        }
                      />
                      <span className={dsCx("ds-to-label")}>to</span>
                      <input
                        type="time"
                        aria-label={`${wd.label} session ${idx + 1} end time`}
                        className={dsCx("ds-time-input")}
                        value={session.endTime}
                        disabled={saving}
                        onChange={(e) =>
                          handleSessionChange(wd.dayOfWeek, idx, { endTime: e.target.value })
                        }
                      />
                      <select
                        aria-label={`${wd.label} session ${idx + 1} duration`}
                        className={dsCx("ds-slot-select")}
                        value={session.slotMinutes}
                        disabled={saving}
                        onChange={(e) =>
                          handleSessionChange(wd.dayOfWeek, idx, {
                            slotMinutes: Number(e.target.value),
                          })
                        }
                      >
                        <option value={10}>10 min</option>
                        <option value={15}>15 min</option>
                        <option value={20}>20 min</option>
                        <option value={30}>30 min</option>
                        <option value={45}>45 min</option>
                        <option value={60}>60 min</option>
                      </select>
                      <button
                        type="button"
                        className={dsCx("ds-remove-btn")}
                        aria-label={`Remove ${wd.label} session ${idx + 1}`}
                        disabled={saving}
                        onClick={() => handleRemoveSession(wd.dayOfWeek, idx)}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className={dsCx("ds-day-actions")}>
                <button
                  type="button"
                  className={dsCx("ds-icon-btn")}
                  disabled={saving || totalBlocks >= 21}
                  onClick={() => handleAddSession(wd.dayOfWeek)}
                >
                  <Icon name="plus" size={14} />
                  <span>Add session</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {validationError ? (
        <div className={dsCx("ds-banner-error")} role="alert">
          <p>{validationError}</p>
        </div>
      ) : null}

      {saveError ? (
        <div className={dsCx("ds-banner-error")} role="alert">
          <p>{saveError}</p>
        </div>
      ) : null}

      {saveSuccess ? (
        <div className={dsCx("ds-banner-success")} role="status">
          <p>{saveSuccess}</p>
        </div>
      ) : null}

      <div className={dsCx("ds-footer")}>
        <span className={dsCx("ds-desc")}>
          {totalBlocks} {totalBlocks === 1 ? "session" : "sessions"} configured ({totalBlocks}/21 max)
        </span>
        <div className={dsCx("ds-actions")}>
          {dirty ? (
            <button
              type="button"
              className={dlCx("dl-btn-secondary")}
              disabled={saving}
              onClick={handleDiscard}
            >
              Discard Changes
            </button>
          ) : null}
          <button
            type="button"
            className={dlCx("dl-btn-primary")}
            disabled={saving}
            onClick={() => void handleSaveClick()}
          >
            {saving ? "Saving Schedule…" : "Save Schedule"}
          </button>
        </div>
      </div>
    </div>
  );
}
