import type { Metadata, Viewport } from "next";
import { Anybody, Martian_Mono, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const head = Anybody({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-anybody",
  display: "swap",
});

const text = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-schibsted",
  display: "swap",
});

const mono = Martian_Mono({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-martian",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Driftwatch: see which lines a Stripe, OpenAI or Twilio update will break",
  description:
    "An open-source command that compares Stripe, OpenAI and Twilio changes with your TypeScript or JavaScript code and lists the lines they break.",
};

export const viewport: Viewport = {
  themeColor: "#ff3d22",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${head.variable} ${text.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
