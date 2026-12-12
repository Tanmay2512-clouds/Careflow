import type { Metadata } from "next";
import { Suspense } from "react";
import { FindCareView } from "@/components/find-care-view";

export const metadata: Metadata = {
  title: "Find Care — CareFlow",
  description: "Discover clinics, find doctors, and check appointment availability on CareFlow.",
};

function FindCareFallback() {
  return (
    <div className="fc-page">
      <div className="fc-container">
        <header className="fc-header">
          <h1 className="fc-title">Find Care</h1>
          <p className="fc-subtitle">
            Discover clinics, find doctors, and check appointment availability.
          </p>
        </header>
        <div className="fc-card-stack" aria-busy="true" aria-label="Loading Find Care">
          {[0, 1, 2].map((item) => (
            <div className="fc-skeleton-card" key={item}>
              <div className="fc-skeleton-main">
                <div className="fc-skeleton-row">
                  <div className="fc-skeleton-line fc-skeleton-title" />
                  <div className="fc-skeleton-badge" />
                </div>
                <div className="fc-skeleton-line fc-skeleton-medium" />
                <div className="fc-skeleton-line fc-skeleton-long" />
              </div>
              <div className="fc-skeleton-btn" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function FindCarePage() {
  return (
    <Suspense fallback={<FindCareFallback />}>
      <FindCareView />
    </Suspense>
  );
}
