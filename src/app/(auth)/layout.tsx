import { Compass, HandCoins, MapPin, Users } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { Photo } from "@/components/media/photo";
import { PHOTOS } from "@/lib/images";

const points = [
  { icon: Compass, text: "Find public group trips, or start your own" },
  { icon: Users, text: "Invite your crew with a single link" },
  { icon: HandCoins, text: "Split every bill fairly and settle up fast" },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm rounded-[var(--radius-card)] bg-surface p-6 shadow-card ring-1 ring-line sm:p-8 lg:bg-transparent lg:p-0 lg:shadow-none lg:ring-0">
            {children}
          </div>
        </div>
      </div>
      <div className="relative isolate hidden overflow-hidden lg:block">
        <Photo src={PHOTOS.auth} alt="Rolling tea gardens in Munnar, Kerala" sizes="55vw" priority overlay="bottom" className="-z-10" />
        <div className="flex h-full flex-col justify-between p-12 text-white">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-navy-900/45 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
            <MapPin className="size-3.5" /> Munnar, Kerala
          </span>
          <div>
            <p className="max-w-md text-4xl font-extrabold leading-tight tracking-tight">
              Less planning stress.
              <br />
              <span className="text-sun-300">More unforgettable journeys.</span>
            </p>
            <ul className="mt-8 space-y-3">
              {points.map((p) => (
                <li key={p.text} className="flex items-center gap-3 text-white/90">
                  <span className="flex size-8 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
                    <p.icon className="size-4 text-sun-300" />
                  </span>
                  {p.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
