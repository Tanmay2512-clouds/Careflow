import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginView } from "@/components/login-view";

export const metadata: Metadata = {
  title: "Sign In — CareFlow",
  description: "Sign in to your CareFlow account to continue.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginView />
    </Suspense>
  );
}
