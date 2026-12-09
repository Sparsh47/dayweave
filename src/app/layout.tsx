import type { Metadata, Viewport } from "next";
import Script from "next/script";
import PwaRegistration from "@/components/pwa-registration";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "Dayweave · Personal workspace",
  description:
    "A self-hosted field journal for daily plans, habits and connected reading notes.",
  applicationName: "Dayweave",
  appleWebApp: { capable: true, title: "Dayweave", statusBarStyle: "default" },
  icons: {
    icon: "/favicon.svg",
    apple: {
      url: "/brand/apple-touch-icon.png",
      sizes: "180x180",
      type: "image/png",
    },
  },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f8f3" },
    { media: "(prefers-color-scheme: dark)", color: "#202722" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Script id="dayweave-install-prompt" strategy="beforeInteractive">{`
          window.addEventListener('beforeinstallprompt', function (event) {
            event.preventDefault();
            window.dayweaveInstallPrompt = event;
          });
          window.addEventListener('appinstalled', function () {
            window.dayweaveInstallPrompt = null;
          });
        `}</Script>
        <PwaRegistration />
        {children}
      </body>
    </html>
  );
}
