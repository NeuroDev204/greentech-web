"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Device, formatPrice } from "@/lib/devices";
import { useFocusTrap } from "./useFocusTrap";

interface DeviceDetailModalProps {
  device: Device | null;
  onClose: () => void;
  onContact: () => void;
  /** false while another modal (contact) is stacked on top */
  active?: boolean;
}

export default function DeviceDetailModal({ device, onClose, onContact, active = true }: DeviceDetailModalProps) {
  const { lang } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  useFocusTrap(panelRef, !!device && active);

  useEffect(() => {
    if (!device) return;
    const trigger = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeRef.current) onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      trigger?.focus?.();
    };
  }, [device, onClose]);

  if (!device) return null;

  const name = lang === "vi" ? device.nameVi : device.nameEn;
  const shortDesc = lang === "vi" ? device.shortDescVi : device.shortDescEn;
  const fullDesc = lang === "vi" ? device.descriptionVi : device.descriptionEn;
  const description = fullDesc?.trim() ? fullDesc : shortDesc;
  const categoryName = device.category
    ? lang === "vi" ? device.category.nameVi : device.category.nameEn
    : "";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={name}
    >
      <div className="absolute inset-0 bg-green-950/50 backdrop-blur-sm fade-up" onClick={onClose} />
      <div ref={panelRef} className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-white rounded-[2rem] clay fade-up">
        <button
          ref={closeRef}
          onClick={onClose}
          aria-label={lang === "vi" ? "Đóng" : "Close"}
          className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-white/90 backdrop-blur flex items-center justify-center text-stone-600 hover:text-green-700 hover:bg-white transition-colors clay-sm cursor-pointer"
        >
          <X size={18} />
        </button>

        <div className="grid md:grid-cols-2">
          <div className="p-5 sm:p-6">
            <div className="relative aspect-square rounded-[1.5rem] overflow-hidden bg-[#f6f3ea]">
              {device.imgSrc && (
                <Image src={device.imgSrc} alt={name} fill className="object-contain z-10 p-5" sizes="(max-width: 768px) 100vw, 50vw" />
              )}
            </div>
          </div>

          <div className="flex flex-col p-6 sm:p-8 pt-2 md:pt-8">
            {categoryName && (
              <div className="text-[11px] font-bold text-green-600 tracking-widest mb-1 uppercase">{categoryName}</div>
            )}
            <h3 className="text-[24px] font-black text-stone-800 leading-tight tracking-[-0.02em] mb-2">{name}</h3>
            <div className="text-[18px] font-bold text-green-700 mb-4">{formatPrice(device.price, lang)}</div>
            <p className="text-[14px] text-stone-600 leading-relaxed mb-6 whitespace-pre-line">{description}</p>
            <button
              type="button"
              onClick={onContact}
              className="mt-auto inline-flex items-center justify-center bg-green-600 hover:bg-green-700 text-white font-bold text-[14px] px-7 py-3.5 rounded-full transition-colors clay-sm cursor-pointer"
            >
              {lang === "vi" ? "Liên hệ" : "Contact"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
