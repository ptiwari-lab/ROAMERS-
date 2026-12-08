import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { DEMO_PATH } from "@/lib/demo-data";

export function SiteFooter() {
  return (
    <footer className="bg-navy-900 text-white/75">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm leading-relaxed">Plan group trips, split costs fairly and travel with people who share your idea of adventure.</p>
        </div>
        {[
          ["Travel", [["Explore public trips", "/explore"], ["Start a trip", "/trips/new"], ["Join with a code", "/join"]]],
          ["Product", [["Sample trip", DEMO_PATH], ["Dashboard", "/dashboard"], ["Notifications", "/notifications"]]],
          ["Account", [["Log in", "/login"], ["Sign up", "/signup"], ["Photo credits", "/credits"]]],
        ].map(([title, links]) => (
          <div key={title as string}>
            <p className="text-sm font-bold text-white">{title as string}</p>
            <ul className="mt-3 space-y-2 text-sm">
              {(links as string[][]).map(([label, href]) => (
                <li key={href}>
                  <Link href={href!} className="hover:text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-7xl px-5 py-5 text-xs text-white/50 sm:px-8">
          © ROAMERS · Photos from Wikimedia Commons under open licences (see Photo credits).
        </p>
      </div>
    </footer>
  );
}
