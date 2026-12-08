import { FlaskConical } from "lucide-react";
import { isLocalPreview } from "@/lib/supabase/config";

/** Shown on every page in `npm run preview:local`, so the test database is never mistaken for Supabase. */
export function LocalPreviewBanner() {
  if (!isLocalPreview) return null;
  return (
    <div role="note" className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-violet-700 px-4 py-1.5 text-center text-xs font-semibold text-white">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden />
      Local preview: a temporary test database on this computer, not Supabase. Everything is erased when it stops.
    </div>
  );
}
