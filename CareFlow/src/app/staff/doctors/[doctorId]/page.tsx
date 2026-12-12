import type { Metadata } from "next";
import { Suspense } from "react";
import { DoctorDetailsView } from "@/components/doctor-details-view";

export const metadata: Metadata = {
  title: "Doctor Details — CareFlow Clinic",
  description: "View doctor information, manage weekly consultation schedules, and review appointments.",
};

export default async function StaffDoctorDetailsPage({
  params,
}: {
  params: Promise<{ doctorId: string }>;
}) {
  const { doctorId } = await params;
  return (
    <Suspense fallback={null}>
      <DoctorDetailsView doctorId={doctorId} />
    </Suspense>
  );
}
