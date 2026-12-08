import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GatherPlay — Good games. Great company.",
  description: "Bring people together with Human Bingo. More group games coming soon."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
