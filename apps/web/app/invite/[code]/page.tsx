import { AuthGate } from "@/components/AuthGate";
import { InviteClient } from "./InviteClient";

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <AuthGate>
      <InviteClient code={code} />
    </AuthGate>
  );
}
