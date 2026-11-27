"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function Tracker() {
  const pathname = usePathname();

  // Track page views
  useEffect(() => {
    console.log(`[Tracker] Page view detected: ${pathname}`);
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
    fetch(`${apiUrl}/analytics/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "visit",
        page: pathname,
      }),
    })
      .then(() => console.log(`[Tracker] Successfully sent page view for: ${pathname}`))
      .catch((err) => console.error("Error tracking view:", err));
  }, [pathname]);

  // Track clicks on anything labeled for contact inquiries
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target || !(target instanceof Element) || typeof target.closest !== "function") {
        return;
      }
      
      // Resolve the closest interactive element (link or button) or target
      const interactive = (target.closest("a, button") || target) as HTMLElement;
      const text = (interactive.innerText || interactive.textContent || "").trim();

      // Look for a link element or inner text triggers
      const isContactTrigger =
        interactive.closest("a[href='/contact']") ||
        text.toLowerCase().includes("inquiry") ||
        text.toLowerCase().includes("tư vấn") ||
        text.toLowerCase().includes("liên hệ") ||
        text.toLowerCase().includes("contact");

      if (isContactTrigger) {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
        fetch(`${apiUrl}/analytics/track`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "contact_click",
            page: pathname,
            metadata: { text },
          }),
        }).catch((err) => console.error("Error tracking click:", err));
      }
    };

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [pathname]);

  return null;
}
