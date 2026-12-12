import type { Metadata } from "next";
import { StaffDashboardView } from "@/components/staff-dashboard-view";

export const metadata: Metadata = {
  title: "Dashboard — CareFlow Clinic",
  description: "Monitor your clinic's appointments, queues, and daily operations.",
};

export default function StaffDashboardPage() {
  return <StaffDashboardView />;
}
