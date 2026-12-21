"use client";
import { useAuth, useUser, UserButton } from "@clerk/nextjs";
import { useMemo } from "react";
import Link from "next/link";
import { dashboardApi } from "@/lib/api";
import { Console } from "./shell";
import { Loading } from "./shared";
export function Session({ children }: { children: React.ReactNode }) {
  const { getToken, sessionId, userId, isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const api = useMemo(() => dashboardApi(getToken), [getToken]);
  if (!isLoaded) return <Loading />;
  if (!isSignedIn || !sessionId || !userId)
    return (
      <main className="authScreen">
        <Link className="btn primary" href="/sign-in">
          Sign in to continue
        </Link>
      </main>
    );
  return (
    <Console
      key={userId + ":" + sessionId}
      api={api}
      account={<UserButton />}
      name={
        user?.id !== userId
          ? "My account"
          : user?.fullName ||
            user?.username ||
            user?.primaryEmailAddress?.emailAddress ||
            "My account"
      }
    >
      {children}
    </Console>
  );
}
