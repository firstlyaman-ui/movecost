import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase:new URL("https://movecost.kedialabs.com"),
  alternates:{canonical:"/"},
  title: "MoveCost — Relocation & Business Setup Cost Planner",
  description: "Estimate what it may cost to move to a new city and start a business there: rent, groceries, utilities, EMIs, setup cost, emergency fund and the best businesses for that city.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
