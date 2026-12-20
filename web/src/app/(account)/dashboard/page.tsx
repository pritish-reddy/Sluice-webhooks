import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { clerkConfigured } from "@/lib/clerk-config";
import Dashboard from "./dashboard";

export default async function DashboardPage() {
  if (!clerkConfigured()) redirect("/sign-in");
  const session = await auth();
  if (!session.isAuthenticated) return session.redirectToSignIn();
  return <Dashboard />;
}
