import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage, AuthPageSkeleton } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Sign up" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <Suspense fallback={<AuthPageSkeleton />}>
      <AuthPage mode="signup" searchParams={searchParams} />
    </Suspense>
  );
}
