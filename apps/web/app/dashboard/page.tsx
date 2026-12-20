import { AuthGate } from "@/components/AuthGate";
import { DashboardClient } from "@/components/chat/DashboardClient";

export default function DashboardPage() {
  return (
    <AuthGate>
      <DashboardClient />
    </AuthGate>
  );
}
