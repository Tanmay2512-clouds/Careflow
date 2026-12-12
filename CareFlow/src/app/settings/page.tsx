import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsView } from "@/components/settings-view";

export const metadata: Metadata = {
  title: "Settings — CareFlow",
  description: "Manage your CareFlow patient account preferences and security.",
};

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsView />
    </Suspense>
  );
}
