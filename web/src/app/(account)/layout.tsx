import { ClerkFailed, ClerkLoaded, ClerkLoading } from "@clerk/nextjs";
import { clerkConfigured } from "@/lib/clerk-config";
import { AccountFrame } from "@/components/ui/account-frame";
import { LoaderCircle, ShieldAlert } from "lucide-react";
export const metadata = { robots: { index: false, follow: false } };
function Notice({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return (
    <AccountFrame>
      <section className="accountNotice" role={error ? "alert" : "status"}>
        {error ? (
          <ShieldAlert size={30} aria-hidden />
        ) : (
          <LoaderCircle
            size={28}
            className="motion-safe:animate-spin"
            aria-hidden
          />
        )}
        <h1>{error ? "Sign-in is unavailable" : "Checking your session…"}</h1>
        <p>{message}</p>
        {error && (
          <a href="" className="btn primary">
            Try again
          </a>
        )}
      </section>
    </AccountFrame>
  );
}
export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!clerkConfigured())
    return (
      <Notice
        error
        message="Account access is not configured for this site. Contact your operator or continue reading the public guides."
      />
    );
  return (
    <>
      <ClerkLoading>
        <Notice message="Connecting to Clerk to verify your account." />
      </ClerkLoading>
      <ClerkFailed>
        <Notice
          error
          message="Authentication could not load. Check your connection and refresh."
        />
      </ClerkFailed>
      <ClerkLoaded>{children}</ClerkLoaded>
    </>
  );
}
