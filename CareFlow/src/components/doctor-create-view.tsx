"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Doctor } from "@/lib/careflow-client";
import { useCareFlow } from "@/components/careflow-provider";
import { dfCx, DoctorProfileForm } from "@/components/doctor-helpers";

const subscribeNoop = () => () => {};

export function DoctorCreateView() {
  const router = useRouter();
  const { user, authLoading } = useCareFlow();

  const mounted = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login?returnTo=%2Fstaff%2Fdoctors%2Fnew");
      return;
    }
    if (user.role !== "STAFF") {
      router.replace("/");
    }
  }, [authLoading, user, router]);

  const handleCreate = async (values: {
    name: string;
    specialty: string;
    qualification: string;
    bio: string;
    avgConsultMinutes: number;
    isActive: boolean;
  }) => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const result = await api<{ doctor: Doctor }>("/api/staff/doctors", {
        method: "POST",
        body: JSON.stringify({
          name: values.name,
          specialty: values.specialty,
          qualification: values.qualification || undefined,
          bio: values.bio || undefined,
          avgConsultMinutes: values.avgConsultMinutes,
          isActive: values.isActive,
        }),
      });
      router.push(`/staff/doctors/${encodeURIComponent(result.doctor.id)}?tab=schedule`);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not add doctor. Please try again.",
      );
      setSubmitting(false);
    }
  };

  if (!mounted || authLoading || !user || user.role !== "STAFF") {
    return (
      <section className={dfCx("df-page")} aria-label="Add Doctor">
        <div className={dfCx("df-container")}>
          <div className={dfCx("df-wrap")}>
            <div className={dfCx("df-card")} style={{ height: 320 }} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={dfCx("df-page")} aria-label="Add Doctor">
      <div className={dfCx("df-container")}>
        <div className={dfCx("df-wrap")}>
          <div className={dfCx("df-breadcrumb-row")}>
            <nav className={dfCx("df-breadcrumb")} aria-label="Breadcrumb">
              <Link href="/staff/doctors" className={dfCx("df-link")}>
                Doctors
              </Link>
              <span aria-hidden="true">/</span>
              <span>Add Doctor</span>
            </nav>
            <Link href="/staff/doctors" className={dfCx("df-link")}>
              ← Back to Doctors
            </Link>
          </div>

          <header className={dfCx("df-header")}>
            <h1 className={dfCx("df-title")}>Add Doctor</h1>
            <p className={dfCx("df-subtitle")}>
              Register a doctor with your clinic and configure their consultation information.
            </p>
          </header>

          <DoctorProfileForm
            mode="create"
            submitting={submitting}
            submitError={submitError}
            onSubmit={handleCreate}
            onCancel={() => router.push("/staff/doctors")}
          />
        </div>
      </div>
    </section>
  );
}
