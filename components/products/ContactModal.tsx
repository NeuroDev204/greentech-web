"use client";

import { useEffect, useRef } from "react";
import { X, Phone, Mail, Facebook } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { CONTACT } from "@/lib/contact";
import { useFocusTrap } from "./useFocusTrap";

interface ContactModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ContactModal({ open, onClose }: ContactModalProps) {
  const { lang } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, open);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    // capture so Esc closes only this modal, not the detail modal beneath it
    document.addEventListener("keydown", onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      trigger?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const title = lang === "vi" ? "Liên hệ với chúng tôi" : "Contact us";
  const rowClass =
    "flex items-center gap-4 p-4 rounded-2xl bg-[#f6f3ea] hover:bg-green-50 transition-colors";
  const iconClass =
    "w-10 h-10 rounded-full bg-green-100 text-green-700 flex items-center justify-center flex-shrink-0";

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="absolute inset-0 bg-green-950/50 backdrop-blur-sm fade-up" onClick={onClose} />
      <div ref={panelRef} className="relative w-full max-w-md bg-white rounded-[2rem] clay fade-up p-6 sm:p-8">
        <button
          ref={closeRef}
          onClick={onClose}
          aria-label={lang === "vi" ? "Đóng" : "Close"}
          className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/90 flex items-center justify-center text-stone-600 hover:text-green-700 transition-colors clay-sm cursor-pointer"
        >
          <X size={18} />
        </button>
        <h3 className="text-[22px] font-black text-stone-800 tracking-[-0.02em] mb-5 pr-10">{title}</h3>
        <div className="flex flex-col gap-3">
          <a href={CONTACT.phoneHref} className={rowClass}>
            <span className={iconClass}><Phone size={18} /></span>
            <span className="text-[14px] font-semibold text-stone-700">{CONTACT.phone}</span>
          </a>
          <a href={CONTACT.emailHref} className={rowClass}>
            <span className={iconClass}><Mail size={18} /></span>
            <span className="text-[14px] font-semibold text-stone-700">{CONTACT.email}</span>
          </a>
          <a href={CONTACT.facebook} target="_blank" rel="noopener noreferrer" className={rowClass}>
            <span className={iconClass}><Facebook size={18} /></span>
            <span className="text-[14px] font-semibold text-stone-700">Facebook</span>
          </a>
        </div>
      </div>
    </div>
  );
}
