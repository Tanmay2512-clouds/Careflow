import type { Metadata } from "next";
import { Suspense } from "react";
import { QueueJoinView } from "@/components/queue-join-view";

export const metadata: Metadata = {
  title: "Join Walk-in Queue — CareFlow",
  description: "Join a clinic walk-in queue and receive your live token number on CareFlow.",
};

export default function QueueJoinPage() {
  return (
    <Suspense fallback={null}>
      <QueueJoinView />
    </Suspense>
  );
}
