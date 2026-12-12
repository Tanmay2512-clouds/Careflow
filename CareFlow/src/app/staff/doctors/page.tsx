import type { Metadata } from "next";
import { DoctorsListView } from "@/components/doctors-list-view";

export const metadata: Metadata = {
  title: "Doctors — CareFlow Clinic",
  description: "Manage your clinic's doctors, consultation schedules, and availability.",
};

export default function StaffDoctorsPage() {
  return <DoctorsListView />;
}
