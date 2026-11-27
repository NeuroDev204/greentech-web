"use client";

import Image from "next/image";
import { useI18n } from "@/lib/i18n";
import { Device, formatPrice } from "@/lib/devices";

interface DeviceCardProps {
  device: Device;
  onOpen: (device: Device) => void;
  onContact: () => void;
}

export default function DeviceCard({ device, onOpen, onContact }: DeviceCardProps) {
  const { lang } = useI18n();
  const name = lang === "vi" ? device.nameVi : device.nameEn;
  const shortDesc = lang === "vi" ? device.shortDescVi : device.shortDescEn;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(device)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpen(device);
        }
      }}
      className="group flex flex-col text-left rounded-[2rem] overflow-hidden bg-white hover:-translate-y-1.5 transition-all p-6 relative cursor-pointer shadow-sm"
    >
      <div className="relative h-48 w-full mb-4 bg-stone-100 rounded-2xl overflow-hidden flex items-center justify-center">
        {device.imgSrc && (
          <Image src={device.imgSrc} alt={name} fill className="object-contain p-2" sizes="(max-width: 640px) 100vw, 350px" />
        )}
      </div>
      <h4 className="text-[16px] font-bold text-stone-800 mb-1">{name}</h4>
      <div className="text-[14px] font-bold text-green-700 mb-2">{formatPrice(device.price, lang)}</div>
      <p className="text-[13px] text-stone-500 line-clamp-2 mb-4">{shortDesc}</p>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onContact();
        }}
        className="mt-auto self-start inline-flex items-center justify-center bg-green-600 hover:bg-green-700 text-white font-bold text-[13px] px-5 py-2.5 rounded-full transition-colors clay-sm cursor-pointer"
      >
        {lang === "vi" ? "Liên hệ" : "Contact"}
      </button>
    </div>
  );
}
