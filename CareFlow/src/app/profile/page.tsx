import type { Metadata } from "next";
import { Suspense } from "react";
import { ProfileView } from "@/components/profile-view";

export const metadata: Metadata = {
  title: "My Profile — CareFlow",
  description: "View and manage your personal CareFlow patient account information.",
};

export default function ProfilePage() {
  return (
    <Suspense fallback={null}>
      <ProfileView />
    </Suspense>
  );
}
