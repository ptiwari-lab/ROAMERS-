import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans, Geist_Mono } from "next/font/google";
import "./globals.css";
import { LocalPreviewBanner } from "@/components/layout/local-preview-banner";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

// Display face for the wordmark and headings.
const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
const DESCRIPTION =
  "ROAMERS is a travel community for group trips: find your people, join or lead a trip, plan the route together and split every cost fairly.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "ROAMERS",
  title: {
    default: "ROAMERS — Find your people. Discover places. Make memories.",
    template: "%s · ROAMERS",
  },
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "ROAMERS",
    title: "ROAMERS — Find your people. Discover places. Make memories.",
    description: DESCRIPTION,
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: "ROAMERS — Find your people. Discover places. Make memories.",
    description: DESCRIPTION,
  },
};

export const viewport: Viewport = {
  themeColor: "#202b46",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${display.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">
        <LocalPreviewBanner />
        {children}
      </body>
    </html>
  );
}
