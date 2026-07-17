"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function Tracker() {
  const pathname = usePathname();

  // Track page views
  useEffect(() => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
    fetch(`${apiUrl}/analytics/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "visit",
        page: pathname,
      }),
    }).catch((err) => console.error("Error tracking view:", err));
  }, [pathname]);

  // Track clicks on anything labeled for contact inquiries
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      
      // Look for a link element or inner text triggers
      const isContactTrigger =
        target.closest("a[href='/contact']") ||
        target.innerText?.toLowerCase().includes("inquiry") ||
        target.innerText?.toLowerCase().includes("tư vấn") ||
        target.innerText?.toLowerCase().includes("liên hệ");

      if (isContactTrigger) {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
        fetch(`${apiUrl}/analytics/track`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "contact_click",
            page: pathname,
            metadata: { text: target.innerText?.trim() || "" },
          }),
        }).catch((err) => console.error("Error tracking click:", err));
      }
    };

    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [pathname]);

  return null;
}
