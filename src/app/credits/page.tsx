import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { SiteFooter } from "@/components/layout/site-footer";
import { PHOTOS, type PhotoKey } from "@/lib/images";
import credits from "../../../public/images/credits.json";

export const metadata: Metadata = { title: "Photo credits" };

type Credit = { file: string; title: string; author: string; license: string; licenseUrl: string | null; source: string };

export default function CreditsPage() {
  const list = Object.entries(credits as Record<string, Credit>).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="bg-canvas">
      <header className="mx-auto flex h-20 max-w-5xl items-center px-5 sm:px-8">
        <Logo />
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-16 sm:px-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">Photo credits</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Every photo in ROAMERS comes from{" "}
          <a href="https://commons.wikimedia.org/" className="font-semibold text-ocean-700 hover:underline">
            Wikimedia Commons
          </a>{" "}
          under an open licence. We resized and cropped them (WebP, 1600×1000) and serve them from this site. Thank you to the photographers below.
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {list.map(([key, c]) => (
            <li key={key} className="flex min-w-0 gap-4 rounded-2xl border border-line bg-surface p-3 shadow-card">
              <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-line">
                {key in PHOTOS && <Image src={PHOTOS[key as PhotoKey]} alt="" fill sizes="112px" className="object-cover" />}
              </div>
              <div className="min-w-0 text-sm">
                <p className="truncate font-semibold text-ink" title={c.title}>
                  {c.title}
                </p>
                <p className="break-words text-ink-muted">By {c.author}</p>
                <p className="mt-1 flex flex-wrap gap-x-3">
                  {c.licenseUrl ? (
                    <a href={c.licenseUrl} className="font-medium text-ocean-700 hover:underline">
                      {c.license}
                    </a>
                  ) : (
                    <span>{c.license}</span>
                  )}
                  <a href={c.source} className="inline-flex items-center gap-1 font-medium text-ocean-700 hover:underline">
                    Source <ExternalLink className="size-3" />
                  </a>
                </p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm">
          <Link href="/" className="font-semibold text-ocean-700 hover:underline">
            ← Back to ROAMERS
          </Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
