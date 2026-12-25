import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppMotionProvider } from "@/components/providers/AppMotionProvider";
import dynamic from "next/dynamic";
import "./globals.css";

// Dev only. The import sits behind the check, so a production build neither sends nor holds the inspector's code.
const DevInspector = process.env.NODE_ENV === "development"
  ? dynamic(() => import("./_dev-inspector/DevInspector").then((m) => m.DevInspector))
  : null;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Poof",
  description: "See where your games stand, and decide what your agents do next.",
};

/**
 * Root layout.
 *
 * Two things are load-bearing here beyond the fonts:
 *  - `<AppMotionProvider>` supplies the app's only `MotionConfig`. framer-motion
 *    defaults to `reducedMotion: "never"`, so without it every `motion.*` element
 *    ignores the OS preference that `globals.css` honours for CSS animations.
 *  - The body floor is token-backed (`bg-background` / `text-text`). It used to
 *    hardcode an arbitrary hex that had drifted one digit off the real
 *    `--background` (#0a0a16), so the page floor never matched the surface ladder
 *    painted on top of it.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-text`}
      >
        <AppMotionProvider>{children}</AppMotionProvider>
        {DevInspector && <DevInspector />}
      </body>
    </html>
  );
}
