import type { Metadata } from "next";
import { Suspense } from "react";
import { MyVisitsView } from "@/components/my-visits-view";

export const metadata: Metadata = {
  title: "My Visits — CareFlow",
  description: "Manage your appointments, view your visit history, and track your active queues.",
};

export default function MyVisitsPage() {
  return (
    <Suspense fallback={null}>
      <MyVisitsView />
    </Suspense>
  );
}
