import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterView } from "@/components/register-view";

export const metadata: Metadata = {
  title: "Create Patient Account — CareFlow",
  description: "Join CareFlow to discover clinics, book appointments, and manage your healthcare visits.",
};

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterView />
    </Suspense>
  );
}
