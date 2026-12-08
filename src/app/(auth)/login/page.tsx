import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage, AuthPageSkeleton } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<AuthPageSkeleton />}>
      <AuthPage mode="login" searchParams={searchParams} />
    </Suspense>
  );
}
