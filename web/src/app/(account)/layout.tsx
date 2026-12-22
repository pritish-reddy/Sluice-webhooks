import { ClerkFailed, ClerkLoaded, ClerkLoading } from "@clerk/nextjs";
import { clerkConfigured } from "@/lib/clerk-config";
import { Brand } from "@/components/ui/brand";
import { ThemeToggle } from "@/components/ui/theme";
export const metadata = { robots: { index: false, follow: false } };
function Notice({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return (
    <main className="authScreen">
      <Brand />
      <ThemeToggle className="authTheme" />
      <p className="panel" role={error ? "alert" : "status"}>
        {message}
      </p>
    </main>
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
        message="Sign-in is unavailable. Configure the existing Clerk application in web/.env.local and restart Next.js."
      />
    );
  return (
    <>
      <ClerkLoading>
        <Notice message="Checking your session…" />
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
