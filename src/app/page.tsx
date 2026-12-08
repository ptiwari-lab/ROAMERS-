import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  CalendarRange,
  Compass,
  HandCoins,
  HeartHandshake,
  MapPin,
  Mountain,
  PiggyBank,
  Receipt,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Wallet,
} from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { ButtonLink } from "@/components/ui/button";
import { HeroPreview } from "@/components/landing/hero-preview";
import { Photo } from "@/components/media/photo";
import { CommunityTrips } from "@/components/landing/community-trips";
import { DEMO_PATH } from "@/lib/demo-data";
import { SiteFooter } from "@/components/layout/site-footer";
import { DESTINATIONS, PHOTOS, CATEGORY_PHOTOS } from "@/lib/images";
import { TRIP_CATEGORIES } from "@/lib/group/options";

const POPULAR = ["ladakh", "goa", "jaipur", "kerala", "varanasi", "manali", "andaman", "hampi"]
  .map((k) => DESTINATIONS.find((d) => d.key === k)!)
  .filter(Boolean);

const EXPERIENCES = [
  { cat: "pilgrimage", title: "Pilgrimage & sacred heritage", body: "Ghats, temples, gurdwaras and shrines, travelling as a group." },
  { cat: "mountains", title: "Mountains", body: "Hill stations, high passes and snowy valleys." },
  { cat: "beach", title: "Beaches & islands", body: "Slow days by the sea with your crew." },
  { cat: "trekking", title: "Trekking", body: "Trails, base camps and summit sunrises." },
  { cat: "adventure", title: "Camping & adventure", body: "Tents under the stars and river days." },
  { cat: "wildlife", title: "Wildlife", body: "Safaris in tiger country and national parks." },
  { cat: "heritage", title: "History & culture", body: "Forts, ruins and living traditions." },
  { cat: "road_trip", title: "Road trips", body: "Long drives, dhabas and detours." },
] as const;

const STEPS = [
  { icon: Compass, title: "Start or find a trip", body: "Create a private trip for your friends, or join a public one from the community." },
  { icon: Route, title: "Plan the route together", body: "Add stops, dates and how you'll travel between them. Everyone sees the same plan." },
  { icon: Receipt, title: "Log costs as you go", body: "Split equally or exactly. Optional extras are opt-in, so nobody pays for what they skip." },
  { icon: HandCoins, title: "Settle up in a few taps", body: "ROAMERS suggests a short list of payments that squares everyone up." },
];

const BENEFITS = [
  { icon: Wallet, tone: "bg-brand-50 text-brand-700", title: "Shared costs, smaller bills", body: "Split stays, cabs and guides across the group, and see exactly what you owe." },
  { icon: Users, tone: "bg-ocean-50 text-ocean-700", title: "Meet your kind of people", body: "Public trips bring together travellers who want the same adventure." },
  { icon: ShieldCheck, tone: "bg-coral-50 text-coral-700", title: "A leader who has it handled", body: "Every trip has a Team Leader for bookings, budget and the plan." },
  { icon: PiggyBank, tone: "bg-sun-50 text-sun-800", title: "A budget everyone can see", body: "Track spending against the plan, with alerts before it runs over." },
];

const CREWS = [
  { key: "goa" as const, title: "College friends", body: "One beach trip, eight people, zero awkward money chats. Optional extras like parasailing stay optional." },
  { key: "kerala" as const, title: "Families", body: "Grandparents to toddlers. One person books the houseboat, everyone settles up after." },
  { key: "varanasi" as const, title: "Pilgrimage groups", body: "Organised journeys with a clear leader, shared costs and a plan everyone can follow." },
  { key: "trekking" as const, title: "Trekking clubs", body: "Public trips with capacity, requirements and a waitlist when the batch fills up." },
];

export default function LandingPage() {
  return (
    <div className="bg-canvas">
      {/* ---------- Hero ---------- */}
      <section className="relative isolate min-h-[640px] overflow-hidden text-white lg:min-h-[720px]">
        <Photo src={PHOTOS.hero} alt="Pangong Tso lake below bare mountains in Ladakh" sizes="100vw" priority overlay="left" className="-z-10" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-canvas to-transparent" aria-hidden />
        <header className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Logo light />
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Site">
            <Link href="/explore" className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-white/90 hover:bg-white/10 hover:text-white sm:inline-flex">
              Explore
            </Link>
            <Link href={DEMO_PATH} className="hidden rounded-xl px-3 py-2 text-sm font-semibold text-white/90 hover:bg-white/10 hover:text-white sm:inline-flex">
              Demo trip
            </Link>
            <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-white/90 hover:bg-white/10 hover:text-white">
              Log in
            </Link>
            <ButtonLink href="/signup" size="sm">
              Sign up
            </ButtonLink>
          </nav>
        </header>

        <div className="mx-auto max-w-7xl px-5 pb-24 pt-12 sm:px-8 sm:pt-20 lg:pt-24">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-inset ring-white/25 backdrop-blur">
            <Sparkles className="size-3.5 text-sun-300" /> Group trips, planned and paid for together
          </p>
          <h1 className="mt-6 max-w-3xl text-[42px] font-extrabold leading-[1.04] tracking-tight sm:text-6xl lg:text-[72px]">
            Less planning stress.
            <br />
            <span className="text-sun-300">More unforgettable journeys.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/85">
            Find a group trip or start your own. Plan the route together, split every bill fairly, and settle up in a few taps.
          </p>

          <form action="/explore" className="mt-8 flex max-w-xl items-center gap-2 rounded-2xl bg-white p-2 shadow-lift" role="search">
            <label htmlFor="hero-q" className="sr-only">
              Where do you want to go?
            </label>
            <MapPin className="ml-2 size-5 shrink-0 text-coral-500" aria-hidden />
            <input
              id="hero-q"
              name="q"
              placeholder="Where to? Try Ladakh, Goa, Varanasi…"
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[15px] text-ink placeholder:text-ink-muted focus:outline-none"
            />
            <button type="submit" className="inline-flex h-11 items-center gap-2 rounded-xl bg-coral-600 px-4 text-sm font-semibold text-white transition hover:bg-coral-700">
              <Search className="size-4" /> <span className="hidden sm:inline">Search trips</span>
            </button>
          </form>

          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href="/explore" size="lg">
              <Compass className="size-5" /> Explore Trips
            </ButtonLink>
            <ButtonLink href="/trips/new" size="lg" variant="secondary" className="border-white/30 bg-white/10 text-white backdrop-blur hover:bg-white/20 hover:text-white">
              Start a Trip <ArrowRight className="size-4" />
            </ButtonLink>
          </div>

          <p className="mt-10 inline-flex items-center gap-1.5 text-xs font-medium text-white/70">
            <MapPin className="size-3.5" /> Pangong Tso, Ladakh
          </p>
        </div>
      </section>

      <main>
        {/* ---------- Popular destinations ---------- */}
        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20" aria-labelledby="popular">
          <SectionHead eyebrow="Where groups are going" id="popular" title="Popular destinations" body="Tap a place to see public trips heading there." />
          <ul className="mt-8 grid auto-rows-[220px] gap-4 sm:grid-cols-2 lg:auto-rows-[240px] lg:grid-cols-4">
            {POPULAR.map((d, i) => (
              <li key={d.key} className={i === 0 ? "sm:col-span-2 sm:row-span-2" : i === 3 ? "lg:col-span-2" : ""}>
                <Link
                  href={`/explore?q=${encodeURIComponent(d.name.split(" ")[0]!)}`}
                  className="group relative flex h-full overflow-hidden rounded-[var(--radius-card)] shadow-card card-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ocean-500"
                >
                  <Photo src={PHOTOS[d.key]} alt={d.name} sizes={i === 0 ? "(min-width: 1024px) 50vw, 100vw" : "(min-width: 1024px) 25vw, 50vw"} overlay="bottom" zoom />
                  <div className="relative mt-auto p-5 text-white">
                    <p className="text-xs font-semibold uppercase tracking-wider text-sun-300">{d.region}</p>
                    <p className={i === 0 ? "text-3xl font-extrabold tracking-tight" : "text-xl font-bold"}>{d.name}</p>
                    <p className="mt-0.5 text-sm text-white/85">{d.tagline}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* ---------- Community trips (real data for signed-in visitors) ---------- */}
        <section className="bg-surface py-16 lg:py-20" aria-labelledby="community">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <SectionHead
              eyebrow="From the community"
              id="community"
              title="Join a trip someone else is leading"
              body="Team Leaders can open their trips to the public. See the plan, the dates and the places left, then join or ask to join."
              action={
                <ButtonLink href="/explore" variant="secondary">
                  Browse all public trips <ArrowRight className="size-4" />
                </ButtonLink>
              }
            />
            <Suspense fallback={<div className="mt-8 h-64 animate-pulse rounded-[var(--radius-card)] bg-canvas" />}>
              <CommunityTrips />
            </Suspense>
          </div>
        </section>

        {/* ---------- How it works ---------- */}
        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20" aria-labelledby="how">
          <SectionHead eyebrow="How ROAMERS works" id="how" title="From “we should go!” to “we're all square”" />
          <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative rounded-[var(--radius-card)] border border-line bg-surface p-6 shadow-card">
                <span className="absolute right-5 top-4 text-5xl font-extrabold text-line" aria-hidden>
                  {i + 1}
                </span>
                <span className="flex size-11 items-center justify-center rounded-2xl bg-ocean-50 text-ocean-600">
                  <s.icon className="size-5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-ink">
                  <span className="sr-only">Step {i + 1}: </span>
                  {s.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ---------- Plan together, split effortlessly ---------- */}
        <section className="relative overflow-hidden bg-navy-800 py-16 text-white lg:py-24" aria-labelledby="split">
          <div className="absolute -right-24 -top-24 size-96 rounded-full bg-coral-500/20 blur-3xl" aria-hidden />
          <div className="absolute -bottom-32 left-10 size-96 rounded-full bg-brand-500/20 blur-3xl" aria-hidden />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1fr_1.05fr]">
            <div>
              <p className="text-sm font-bold uppercase tracking-wider text-sun-300">Plan together · split effortlessly</p>
              <h2 id="split" className="mt-3 text-3xl font-extrabold tracking-tight sm:text-5xl">
                The money side of travel, finally calm.
              </h2>
              <ul className="mt-8 space-y-5">
                {[
                  [CalendarRange, "One shared itinerary", "Stops, dates and travel modes the whole group can see and edit."],
                  [Receipt, "Fair splits, to the paisa", "Equal or exact shares. Late joiners and early leavers only pay for their days."],
                  [HeartHandshake, "Opt in, never surprised", "Optional extras go out as requests. Only people who accept are charged."],
                  [HandCoins, "Settle with fewer payments", "Clear “who pays whom” suggestions, and you mark each one as paid."],
                ].map(([Icon, title, body]) => {
                  const I = Icon as typeof Receipt;
                  return (
                    <li key={title as string} className="flex gap-4">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sun-300">
                        <I className="size-5" />
                      </span>
                      <div>
                        <p className="font-bold">{title as string}</p>
                        <p className="text-sm leading-relaxed text-white/70">{body as string}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <ButtonLink href={DEMO_PATH} size="lg" className="mt-9">
                Try the sample trip <ArrowRight className="size-4" />
              </ButtonLink>
              <p className="mt-3 text-xs text-white/60">No sign-up needed. It&apos;s a demo with sample data.</p>
            </div>
            <div className="text-ink">
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* ---------- Experiences ---------- */}
        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20" aria-labelledby="experiences">
          <SectionHead eyebrow="Find your kind of trip" id="experiences" title="Discover different travel experiences" />
          <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {EXPERIENCES.map((e) => (
              <li key={e.cat}>
                <Link
                  href={`/explore?category=${e.cat}`}
                  className="group relative flex aspect-[4/5] overflow-hidden rounded-[var(--radius-card)] shadow-card card-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ocean-500 sm:aspect-[4/3]"
                >
                  <Photo src={PHOTOS[CATEGORY_PHOTOS[e.cat]!]} alt="" sizes="(min-width: 1024px) 25vw, 50vw" overlay="bottom" zoom />
                  <div className="relative mt-auto p-4 text-white">
                    <p className="font-bold leading-tight">{e.title}</p>
                    <p className="mt-1 hidden text-xs text-white/80 sm:block">{e.body}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-ink-muted">
            {TRIP_CATEGORIES.length} trip categories in all. Labels describe the trip; anyone can choose to join.
          </p>
        </section>

        {/* ---------- Benefits ---------- */}
        <section className="bg-surface py-16 lg:py-20" aria-labelledby="benefits">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <SectionHead eyebrow="Why travel as a group" id="benefits" title="Better together, without the spreadsheet" />
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {BENEFITS.map((b) => (
                <li key={b.title} className="rounded-[var(--radius-card)] bg-canvas p-6">
                  <span className={`flex size-11 items-center justify-center rounded-2xl ${b.tone}`}>
                    <b.icon className="size-5" />
                  </span>
                  <h3 className="mt-5 font-bold text-ink">{b.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{b.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- Community / crews ---------- */}
        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20" aria-labelledby="crews">
          <SectionHead eyebrow="Community" id="crews" title="Made for every kind of crew" body="However you travel, the plan and the money stay in one place." />
          <ul className="mt-8 grid gap-5 md:grid-cols-2">
            {CREWS.map((c) => (
              <li key={c.title} className="group flex overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card card-lift">
                <div className="relative w-2/5 shrink-0">
                  <Photo src={PHOTOS[c.key]} alt="" sizes="(min-width: 768px) 20vw, 40vw" zoom />
                </div>
                <div className="p-5 sm:p-6">
                  <Star className="size-5 text-sun-500" aria-hidden />
                  <h3 className="mt-2 text-lg font-bold text-ink">{c.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{c.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* ---------- Final CTA ---------- */}
        <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
          <div className="relative isolate overflow-hidden rounded-[2rem] px-6 py-14 text-white sm:px-12 sm:py-20">
            <Photo src={PHOTOS.dhankar} alt="Dhankar monastery on a cliff in Spiti valley" sizes="(min-width: 1280px) 1200px, 100vw" overlay="left" className="-z-10" />
            <Mountain className="size-8 text-sun-300" aria-hidden />
            <h2 className="mt-4 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-5xl">Your next group trip starts here.</h2>
            <p className="mt-4 max-w-lg text-white/85">Create a trip in under a minute, invite your crew with a link, and let ROAMERS keep everyone square.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/signup" size="lg">
                Create your free account
              </ButtonLink>
              <ButtonLink href="/explore" size="lg" variant="secondary" className="border-white/30 bg-white/10 text-white backdrop-blur hover:bg-white/20 hover:text-white">
                Explore trips
              </ButtonLink>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function SectionHead({ eyebrow, title, body, id, action }: { eyebrow: string; title: string; body?: string; id: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <p className="text-sm font-bold uppercase tracking-wider text-coral-600">{eyebrow}</p>
        <h2 id={id} className="mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
          {title}
        </h2>
        {body && <p className="mt-3 text-ink-muted">{body}</p>}
      </div>
      {action}
    </div>
  );
}
