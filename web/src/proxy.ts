import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { canonical } from "@/lib/site";
import { clerkConfigured } from "@/lib/clerk-config";

const isDashboard = (path: string) => path === "/dashboard" || path.startsWith("/dashboard/");

const clerk = clerkMiddleware(
  async (auth, request) => {
    if (isDashboard(request.nextUrl.pathname)) await auth.protect();
  },
  {
    signInUrl: "/sign-in",
    signUpUrl: "/sign-up",
    authorizedParties: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_")
      ? [canonical]
      : ["http://localhost:3000"],
  },
);

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  // No keyless provisioning. The dashboard also requires auth at render time.
  if (!clerkConfigured()) {
    if (isDashboard(request.nextUrl.pathname)) {
      return NextResponse.redirect(new URL("/sign-in", request.url));
    }
    return NextResponse.next();
  }
  return clerk(request, event);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
