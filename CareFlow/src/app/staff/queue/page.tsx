import type { Metadata } from "next";
import { StaffQueueView } from "@/components/staff-queue-view";

export const metadata: Metadata = {
  title: "Queue Management — CareFlow Clinic",
  description: "Manage walk-in patients and monitor the clinic's active queues.",
};

export default function StaffQueuePage() {
  return <StaffQueueView />;
}
