import type { Metadata } from "next";
import { Suspense } from "react";
import { ClinicDetailsView } from "@/components/clinic-details-view";

export const metadata: Metadata = {
  title: "Clinic Details — CareFlow",
  description: "View clinic information, doctor schedules, appointment availability, and walk-in queue status on CareFlow.",
};

function ClinicDetailsFallback() {
  return (
    <div className="cd-page">
      <div className="cd-container">
        <div className="cd-skeleton-breadcrumb" aria-hidden="true" />
        <div className="cd-layout">
          <div className="cd-main-col" aria-busy="true" aria-label="Loading clinic details">
            <div className="cd-card cd-skeleton-block">
              <div className="cd-skeleton-line cd-skeleton-heading" />
              <div className="cd-skeleton-line cd-skeleton-sub" />
              <div className="cd-skeleton-line cd-skeleton-body" />
            </div>
            <div className="cd-card cd-skeleton-block">
              <div className="cd-skeleton-line cd-skeleton-section" />
              <div className="cd-skeleton-line cd-skeleton-body" />
              <div className="cd-skeleton-line cd-skeleton-body" />
            </div>
          </div>
          <aside className="cd-side-col" aria-hidden="true">
            <div className="cd-card cd-skeleton-block">
              <div className="cd-skeleton-line cd-skeleton-section" />
              <div className="cd-skeleton-line cd-skeleton-body" />
              <div className="cd-skeleton-btn" />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

export default async function ClinicDetailsPage({
  params,
}: {
  params: Promise<{ clinicId: string }>;
}) {
  const { clinicId } = await params;
  return (
    <Suspense fallback={<ClinicDetailsFallback />}>
      <ClinicDetailsView clinicId={clinicId} />
    </Suspense>
  );
}
