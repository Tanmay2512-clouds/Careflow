export type User = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "PATIENT" | "STAFF";
  clinicId: string | null;
};

export type Schedule = {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  isActive: boolean;
};

export type Doctor = {
  id: string;
  name: string;
  specialty: string;
  qualification?: string | null;
  bio?: string | null;
  avgConsultMinutes: number;
  isActive?: boolean;
  schedules?: Schedule[];
};

export type Clinic = {
  id: string;
  name: string;
  description?: string | null;
  address: string;
  city: string;
  phone: string;
  email?: string | null;
  specialties: string[];
  openingTime: string;
  closingTime: string;
  isOpenNow?: boolean;
  waitingCount?: number;
  doctorCount?: number;
  doctors?: Doctor[];
  today?: { waiting: number; inConsultation: number; lastToken: number };
};

export type Appointment = {
  id: string;
  dateTime: string;
  day: string;
  status: string;
  reason?: string | null;
  doctor: Pick<Doctor, "id" | "name" | "specialty">;
  clinic: Pick<Clinic, "id" | "name" | "address" | "city">;
  patient?: { id: string; name: string; phone: string | null };
  queueEntries?: { id: string; status: string; tokenCode: string }[];
};

export type QueueEntry = {
  id: string;
  tokenNumber: number;
  tokenCode: string;
  status: string;
  type: "APPOINTMENT" | "WALK_IN";
  patientName: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  specialty: string;
  position: number;
  estimatedWaitMinutes: number;
  clinic?: Pick<Clinic, "id" | "name" | "address" | "city" | "phone"> | null;
};

export type StaffOverview = {
  day: string;
  clinic: Clinic;
  doctors: number;
  appointments: Appointment[];
  queue: { entries: QueueEntry[]; nowServing: QueueEntry[]; waiting: QueueEntry[] };
  stats: Record<string, number | null>;
};

export type AuthMode = "login" | "register";
export type View = "discover" | "visits" | "staff";
export type StaffTab = "overview" | "queue" | "appointments" | "doctors" | "clinic";

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "Something went wrong. Please try again.");
  }
  return data as T;
}

export function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, "0")}-${`${now.getDate()}`.padStart(2, "0")}`;
}

export function formatDay(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function formatDateTime(value: string) {
  return new Date(value).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatTime(value: string) {
  return new Date(value).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatWait(minutes: number) {
  if (minutes <= 0) return "Up next";
  if (minutes < 60) return `About ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `About ${hours} hr ${rest} min` : `About ${hours} hr`;
}

export function getUserInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}
