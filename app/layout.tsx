import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Release Recovery Lab",
  description: "A simulated release incident for on-call engineers and release leads.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
