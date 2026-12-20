import { ClerkFailed, ClerkLoaded, ClerkLoading } from "@clerk/nextjs";
import { clerkConfigured } from "@/lib/clerk-config";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  if (!clerkConfigured()) {
    return (
      <p role="alert" className="panel mt-12">
        Sign-in is unavailable. Configure the existing Clerk application in web/.env.local and restart Next.js.
      </p>
    );
  }
  return (
    <>
      <ClerkLoading><p role="status" className="mt-12">Checking your session…</p></ClerkLoading>
      <ClerkFailed><p role="alert" className="mt-12">Authentication could not load. Refresh to try again.</p></ClerkFailed>
      <ClerkLoaded>{children}</ClerkLoaded>
    </>
  );
}
