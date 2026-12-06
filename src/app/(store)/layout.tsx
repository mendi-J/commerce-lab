import { Suspense } from "react";
import { StoreHeader } from "@/components/store/header";
import { StoreFooter } from "@/components/store/footer";
import { SessionWatcher } from "@/components/store/session-watcher";

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={<div className="h-[105px] border-b border-slate-200 bg-white md:h-[145px]" />}>
        <StoreHeader />
      </Suspense>
      <SessionWatcher />
      <main id="main" className="flex-1">{children}</main>
      <StoreFooter />
    </>
  );
}
