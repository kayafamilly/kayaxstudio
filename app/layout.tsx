import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Manrope } from "next/font/google";
import "./globals.css";
import { siteUrl } from "@/lib/site";

const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument-sans" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope" });

export const viewport: Viewport = {
  themeColor: "#f4f1ea",
  colorScheme: "light",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "kayaXstudio", template: "%s | kayaXstudio" },
  description: "kayaXstudio designs and ships ambitious digital products.",
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    siteName: "kayaXstudio",
    images: [{ url: "/og.png", width: 1536, height: 1024, alt: "kayaXstudio" }],
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className={`${instrumentSans.variable} ${manrope.variable} bg-[#f4f1ea] font-sans text-[#0d0e12] antialiased`}>
        {children}
      </body>
    </html>
  );
}
