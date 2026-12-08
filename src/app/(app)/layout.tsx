import { Suspense } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { MobileTabBar, MobileTopBar } from "@/components/layout/mobile-nav";
import { UserMenu, UserMenuSkeleton } from "@/components/layout/user-menu";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const footer = (
    <Suspense fallback={<UserMenuSkeleton />}>
      <UserMenu />
    </Suspense>
  );
  return (
    <div className="min-h-dvh">
      <Sidebar footer={footer} />
      <MobileTopBar footer={footer} />
      <div className="pb-24 lg:pb-0 lg:pl-64">
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
      </div>
      <MobileTabBar />
    </div>
  );
}
