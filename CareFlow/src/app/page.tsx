import { Suspense } from "react";
import CareFlowApp from "./careflow-app";

export default function Home() {
  return (
    <Suspense fallback={null}>
      <CareFlowApp />
    </Suspense>
  );
}
