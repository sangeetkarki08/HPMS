import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HydroWatch — Hydropower Project Monitoring",
  description: "Monitor a hydropower project from feasibility through construction, commissioning and operation.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
