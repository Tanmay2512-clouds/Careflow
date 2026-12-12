import type { Metadata } from "next";
import { StaffAppointmentsView } from "@/components/staff-appointments-view";

export const metadata: Metadata = {
  title: "Appointments — CareFlow Clinic",
  description: "View and manage scheduled patient appointments for your clinic.",
};

export default function StaffAppointmentsPage() {
  return <StaffAppointmentsView />;
}
