import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Aura Skin Care – AI Facial Skin Analysis",
  description:
    "Upload a face photo and let our AI detect acne, wrinkles, scars, pigmentation, pores, eye bags, hydration and more — with visual annotations directly on your image.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#0f172a] text-slate-50">
        {children}
      </body>
    </html>
  );
}
