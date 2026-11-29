import type { Metadata, Viewport } from "next";
import { Archivo, Big_Shoulders } from "next/font/google";
import type { ReactNode } from "react";
import { BRAND_COLOR, BRAND_DESCRIPTION } from "@/app/brand-glyph";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google at runtime. Big Shoulders with its optical size axis
// draws the large figures with the cut of its Display version. next/font has no metrics to fit a fallback to it, so
// until it loads a system condensed face stands in.
const display = Big_Shoulders({
  subsets: ["latin"],
  axes: ["opsz"],
  display: "swap",
  adjustFontFallback: false,
  fallback: ["Arial Narrow", "sans-serif-condensed", "sans-serif"],
  variable: "--font-big-shoulders",
});
const body = Archivo({ subsets: ["latin"], display: "swap", variable: "--font-archivo" });

export const metadata: Metadata = {
  title: { default: "Inercia", template: "%s · Inercia" },
  description: BRAND_DESCRIPTION,
};

// The browser bar of the installed app, the same colour as the manifest's theme_color.
export const viewport: Viewport = { themeColor: BRAND_COLOR };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
