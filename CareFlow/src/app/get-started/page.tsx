import type { Metadata } from "next";
import { GetStartedView } from "@/components/get-started-view";

export const metadata: Metadata = {
  title: "Get Started — CareFlow",
  description: "Choose how you would like to use CareFlow as a patient or clinic administrator.",
};

export default function GetStartedPage() {
  return <GetStartedView />;
}
