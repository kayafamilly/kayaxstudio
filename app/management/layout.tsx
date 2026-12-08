import type { Metadata } from "next";
import { Manrope } from "next/font/google";
import "../globals.css";
const managementFont = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
export const metadata: Metadata = {
  title: "Management — kayaXstudio",
  robots: { index: false, follow: false },
};
export default function ManagementLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr">
      <body className={`${managementFont.variable} bg-[#f5f6fa] font-sans text-[#172039] antialiased`}>
        {children}
      </body>
    </html>
  );
}
