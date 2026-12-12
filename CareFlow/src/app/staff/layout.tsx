import { ClinicPortalShell } from "@/components/clinic-portal/clinic-portal-shell";

export default function StaffPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ClinicPortalShell>{children}</ClinicPortalShell>;
}
