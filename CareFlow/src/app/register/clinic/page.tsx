import type { Metadata } from "next";
import { ClinicRegistrationView } from "@/components/clinic-registration-view";

export const metadata: Metadata = {
  title: "Register Your Clinic — CareFlow",
  description:
    "Join CareFlow to manage your clinic, appointments, doctors, and patient queues in one place.",
};

export default function ClinicRegistrationPage() {
  return <ClinicRegistrationView />;
}
