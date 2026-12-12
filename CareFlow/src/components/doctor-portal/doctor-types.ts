import { Appointment, Doctor, QueueEntry } from "@/lib/careflow-client";

export type DoctorWorkspaceTab =
  | "dashboard"
  | "appointments"
  | "queue"
  | "schedule"
  | "profile"
  | "settings";

export type DoctorSessionProfile = {
  userId: string;
  email: string;
  phone?: string | null;
  doctor: Doctor;
  clinic: {
    id: string;
    name: string;
    address?: string;
    city?: string;
  };
};

export type DoctorQueueItem = QueueEntry & {
  joinedAt?: string;
  startedAt?: string | null;
};

export type DoctorWorkspaceStats = {
  todayAppointments: number;
  waitingPatients: number;
  completedConsultations: number;
  remainingAppointments: number;
};

export type DoctorWorkspaceSnapshot = {
  day: string;
  session: DoctorSessionProfile;
  stats: DoctorWorkspaceStats;
  appointments: Appointment[];
  queueEntries: DoctorQueueItem[];
  currentConsultation: DoctorQueueItem | null;
  nowServingToken: string | null;
  nextEligiblePatient: DoctorQueueItem | null;
};

export type ConsultationActionType = "START" | "COMPLETE" | "NO_SHOW";

export function makeCssHelper(styles: Record<string, string> | undefined) {
  return (name: string): string => {
    const mapped = styles?.[name];
    return typeof mapped === "string" && mapped.length > 0 ? mapped : name;
  };
}
