"use client";

import { useEffect } from "react";
import { registerDayweaveWorker } from "@/lib/pwa";

export default function PwaRegistration() {
  useEffect(() => {
    if (window.isSecureContext && "serviceWorker" in navigator) {
      void registerDayweaveWorker().catch(() => {
        // Browsing still works. Enabling push in Settings can retry registration.
      });
    }
  }, []);
  return null;
}
