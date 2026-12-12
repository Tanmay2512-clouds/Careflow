import type { Metadata } from "next";
import { DoctorCreateView } from "@/components/doctor-create-view";

export const metadata: Metadata = {
  title: "Add Doctor — CareFlow Clinic",
  description: "Register a doctor with your clinic and configure consultation details.",
};

export default function NewDoctorPage() {
  return <DoctorCreateView />;
}
