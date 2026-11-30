"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Device, formatPrice } from "@/lib/devices";
import {
  formatBatterySpecs,
  formatInverterSpecs,
  getDeviceCategoryName,
  getDeviceDescription,
  getDeviceDisplayName,
} from "@/lib/deviceCatalog";
import DeviceThumb from "./DeviceThumb";
import { useFocusTrap } from "./useFocusTrap";

interface DeviceDetailModalProps {
  device: Device | null;
  onClose: () => void;
  onContact: () => void;
  /** false while another modal (contact) is stacked on top */
  active?: boolean;
}

export default function DeviceDetailModal({
  device,
  onClose,
  onContact,
  active = true,
}: DeviceDetailModalProps) {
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

  const name = getDeviceDisplayName(device, lang);
  const description = getDeviceDescription(device, lang);
  const categoryName = getDeviceCategoryName(device, lang);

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
            <DeviceThumb
              src={device.imgSrc}
              alt={name}
              className="aspect-square rounded-[1.5rem] bg-[#f6f3ea]"
              sizes="(max-width: 768px) 100vw, 50vw"
              iconSize={36}
            />
          </div>

          <div className="flex flex-col p-6 sm:p-8 pt-2 md:pt-8">
            {(categoryName || device.brand?.name) && (
              <div className="text-[11px] font-bold text-green-600 tracking-widest mb-1 uppercase">
                {[categoryName, device.brand?.name].filter(Boolean).join(" · ")}
              </div>
            )}
            <h3 className="text-[24px] font-black text-stone-800 leading-tight tracking-[-0.02em] mb-2">{name}</h3>
            <div className="text-[18px] font-bold text-green-700 mb-4">{formatPrice(device.price, lang)}</div>
            {device.specs && (
              <div className="flex flex-wrap gap-2 mb-4" aria-label={formatInverterSpecs(device.specs)}>
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-stone-100 text-stone-700 text-[12px] font-semibold">
                  {lang === "vi" ? "Công suất:" : "Power:"} {device.specs.powerKw} kW
                </span>
                {device.specs.phase && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-stone-100 text-stone-700 text-[12px] font-semibold">
                    {device.specs.phase}
                  </span>
                )}
                {device.specs.inverterType && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-green-50 text-green-800 text-[12px] font-semibold">
                    {device.specs.inverterType}
                  </span>
                )}
              </div>
            )}
            {device.batterySpecs && (
              <div className="flex flex-wrap gap-2 mb-4" aria-label={formatBatterySpecs(device.batterySpecs)}>
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-stone-100 text-stone-700 text-[12px] font-semibold">
                  {lang === "vi" ? "Dung lượng:" : "Capacity:"} {device.batterySpecs.capacityKwh} kWh
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-stone-100 text-stone-700 text-[12px] font-semibold">
                  {device.batterySpecs.voltageV} V
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-green-50 text-green-800 text-[12px] font-semibold">
                  {device.batterySpecs.batteryType}
                </span>
                {device.batterySpecs.dodPercent !== null && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-stone-100 text-stone-700 text-[12px] font-semibold">
                    DoD {device.batterySpecs.dodPercent}%
                  </span>
                )}
              </div>
            )}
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
