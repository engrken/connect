import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GatherPlay Human Bingo — Find your people",
  description: "A live, mobile-friendly Human Bingo game for events, teams, classrooms and gatherings."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="min-h-screen antialiased">{children}</body></html>;
}
