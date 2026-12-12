import type { Metadata } from "next";
import { Suspense } from "react";
import { QueueTrackingView } from "@/components/queue-tracking-view";

export const metadata: Metadata = {
  title: "Track Your Queue — CareFlow",
  description:
    "View your live queue token, current serving status, and estimated wait time on CareFlow.",
};

export default async function QueueTrackingPage({
  params,
}: {
  params: Promise<{ queueId: string }>;
}) {
  const { queueId } = await params;
  return (
    <Suspense fallback={null}>
      <QueueTrackingView queueId={queueId} />
    </Suspense>
  );
}
