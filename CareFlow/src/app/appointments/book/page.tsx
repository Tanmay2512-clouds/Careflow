import type { Metadata } from "next";
import { Suspense } from "react";
import { AppointmentBookingView } from "@/components/appointment-booking-view";

export const metadata: Metadata = {
  title: "Book Appointment — CareFlow",
  description:
    "Select an available date and time slot to book your clinic appointment on CareFlow.",
};

export default function BookAppointmentPage() {
  return (
    <Suspense fallback={null}>
      <AppointmentBookingView />
    </Suspense>
  );
}
