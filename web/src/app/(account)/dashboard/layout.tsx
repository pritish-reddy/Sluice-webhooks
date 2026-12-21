import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { clerkConfigured } from "@/lib/clerk-config";
import { Session } from "@/features/dashboard/session";
import "@/features/dashboard/console.css";
export const metadata = { title: "Dashboard" };
export default async function Protected({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!clerkConfigured()) redirect("/sign-in");
  const session = await auth();
  if (!session.isAuthenticated) return session.redirectToSignIn();
  return <Session>{children}</Session>;
}
