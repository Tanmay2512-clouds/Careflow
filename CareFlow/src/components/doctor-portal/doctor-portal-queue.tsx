"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatTime } from "@/lib/careflow-client";
import { getQueueStatusMeta, sdCx, StaffConfirmModal } from "@/components/staff-shared";
import {
  ConsultationActionType,
  DoctorQueueItem,
  makeCssHelper,
} from "@/components/doctor-portal/doctor-types";
import styles from "@/components/doctor-queue.module.css";

const drqCx = makeCssHelper(styles as Record<string, string>);
const POLL_INTERVAL_MS = 15_000;

export function DoctorPortalQueue({
  entries,
  nowServingToken,
  loading,
  refreshing,
  error,
  busyId,
  onRefresh,
  onAction,
}: {
  entries: DoctorQueueItem[];
  nowServingToken: string | null;
  loading: boolean;
  refreshing: boolean;
  error: string;
  busyId: string | null;
  onRefresh: () => Promise<void> | void;
  onAction: (queueId: string, action: ConsultationActionType) => Promise<void> | void;
}) {
  const [noShowTarget, setNoShowTarget] = useState<DoctorQueueItem | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    let intervalId: number | undefined;
    const triggerPoll = () => {
      if (inFlightRef.current || refreshing || document.visibilityState !== "visible") return;
      inFlightRef.current = true;
      Promise.resolve(onRefresh()).finally(() => {
        inFlightRef.current = false;
      });
    };
    const startPolling = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      if (document.visibilityState !== "visible") return;
      intervalId = window.setInterval(triggerPoll, POLL_INTERVAL_MS);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        triggerPoll();
        startPolling();
      } else if (intervalId !== undefined) {
        window.clearInterval(intervalId);
        intervalId = undefined;
      }
    };
    startPolling();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      if (intervalId !== undefined) window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refreshing, onRefresh]);

  const waiting = useMemo(() => entries.filter((e) => e.status === "WAITING"), [entries]);
  const inConsult = useMemo(() => entries.filter((e) => e.status === "IN_CONSULTATION"), [entries]);
  const completed = useMemo(() => entries.filter((e) => e.status === "COMPLETED"), [entries]);
  const nextEligible = waiting[0] ?? null;

  return (
    <section className={drqCx("drq-page")} aria-label="Patient Queue">
      <div className={drqCx("drq-container")}>
        <header className={drqCx("drq-header")}>
          <div>
            <h1 className={drqCx("drq-title")}>Patient Queue</h1>
            <p className={drqCx("drq-subtitle")}>
              Monitor and manage patients assigned to your consultation queue.
            </p>
          </div>
          <button
            type="button"
            className={sdCx("sd-btn-secondary")}
            disabled={refreshing}
            onClick={() => void onRefresh()}
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </header>

        <div className={drqCx("drq-stats-grid")}>
          <article className={drqCx("drq-stat-card")}>
            <span className={drqCx("drq-stat-label")}>Current Serving Token</span>
            <p className={`${drqCx("drq-stat-val")} ${drqCx("drq-stat-primary")}`}>
              {nowServingToken ?? "None"}
            </p>
          </article>
          <article className={drqCx("drq-stat-card")}>
            <span className={drqCx("drq-stat-label")}>Waiting Patients</span>
            <p className={drqCx("drq-stat-val")}>{waiting.length}</p>
          </article>
          <article className={drqCx("drq-stat-card")}>
            <span className={drqCx("drq-stat-label")}>In Consultation</span>
            <p className={drqCx("drq-stat-val")}>{inConsult.length}</p>
          </article>
          <article className={drqCx("drq-stat-card")}>
            <span className={drqCx("drq-stat-label")}>Completed Consultations</span>
            <p className={drqCx("drq-stat-val")}>{completed.length}</p>
          </article>
        </div>

        <section className={drqCx("drq-card")} aria-label="Assigned queue table">
          <div className={drqCx("drq-toolbar")}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Assigned Queue</h2>
            {nextEligible ? (
              <button
                type="button"
                className={sdCx("sd-btn-primary")}
                disabled={Boolean(busyId)}
                onClick={() => void onAction(nextEligible.id, "START")}
              >
                {busyId === nextEligible.id
                  ? "Calling Next Patient…"
                  : `Call Next Patient (${nextEligible.tokenCode})`}
              </button>
            ) : null}
          </div>

          {loading ? (
            <p style={{ fontSize: 14, color: "#64748b" }}>Loading patient queue…</p>
          ) : error ? (
            <div role="alert">
              <p style={{ margin: "0 0 12px", color: "#b91c1c" }}>{error}</p>
              <button type="button" className={sdCx("sd-btn-small")} onClick={() => void onRefresh()}>
                Retry
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className={sdCx("sd-empty-box")}>
              <h3 className={sdCx("sd-empty-title")}>No patients in your queue</h3>
              <p className={sdCx("sd-empty-desc")}>
                Checked-in and walk-in patients assigned to you will appear here.
              </p>
            </div>
          ) : (
            <div className={drqCx("drq-table-wrap")}>
              <table className={drqCx("drq-table")}>
                <thead>
                  <tr>
                    <th scope="col">Token Number</th>
                    <th scope="col">Patient Name</th>
                    <th scope="col">Visit Type</th>
                    <th scope="col">Joined At</th>
                    <th scope="col">Queue Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => {
                    const meta = getQueueStatusMeta(entry.status);
                    return (
                      <tr key={entry.id}>
                        <td>
                          <span className={drqCx("drq-token-chip")}>{entry.tokenCode}</span>
                        </td>
                        <td>{entry.patientName}</td>
                        <td>{entry.type === "WALK_IN" ? "Walk-in" : "Appointment"}</td>
                        <td>{entry.joinedAt ? formatTime(entry.joinedAt) : "—"}</td>
                        <td>
                          <span className={`${sdCx("sd-badge")} ${sdCx(meta.badgeClass)}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            {entry.status === "WAITING" ? (
                              <>
                                <button
                                  type="button"
                                  className={sdCx("sd-btn-small")}
                                  disabled={Boolean(busyId)}
                                  onClick={() => void onAction(entry.id, "START")}
                                >
                                  Start Consultation
                                </button>
                                <button
                                  type="button"
                                  className={sdCx("sd-btn-small")}
                                  disabled={Boolean(busyId)}
                                  onClick={() => setNoShowTarget(entry)}
                                >
                                  Mark No-show
                                </button>
                              </>
                            ) : null}
                            {entry.status === "IN_CONSULTATION" ? (
                              <button
                                type="button"
                                className={sdCx("sd-btn-small")}
                                disabled={Boolean(busyId)}
                                onClick={() => void onAction(entry.id, "COMPLETE")}
                              >
                                Complete Consultation
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {noShowTarget ? (
          <StaffConfirmModal
            title={`Mark ${noShowTarget.tokenCode} as no-show?`}
            description={`Mark ${noShowTarget.patientName} as no-show and remove them from your active waiting queue?`}
            confirmLabel="Mark No-show"
            busy={busyId === noShowTarget.id}
            onConfirm={() => {
              const id = noShowTarget.id;
              setNoShowTarget(null);
              void onAction(id, "NO_SHOW");
            }}
            onClose={() => setNoShowTarget(null)}
          />
        ) : null}
      </div>
    </section>
  );
}
