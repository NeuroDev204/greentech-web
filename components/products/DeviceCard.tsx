"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Device, formatPrice } from "@/lib/devices";
import { formatInverterSpecs, getDeviceDisplayName, getDeviceShortDesc } from "@/lib/deviceCatalog";
import DeviceThumb from "./DeviceThumb";

interface DeviceCardProps {
  device: Device;
  categoryLabel?: string;
  onOpen: (device: Device) => void;
  onContact: () => void;
  /** Admin-only controls: both must be given for the edit/delete icons to render. */
  onEdit?: (device: Device) => void;
  onDelete?: (device: Device) => void;
}

export default function DeviceCard({
  device,
  categoryLabel,
  onOpen,
  onContact,
  onEdit,
  onDelete,
}: DeviceCardProps) {
  const { lang } = useI18n();
  const name = getDeviceDisplayName(device, lang);
  const shortDesc = getDeviceShortDesc(device, lang);
  const specsLine = formatInverterSpecs(device.specs);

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
      {onEdit && onDelete && (
        <div className="absolute top-3 right-3 z-10 flex gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit(device);
            }}
            aria-label={lang === "vi" ? "Sửa thiết bị" : "Edit device"}
            className="p-2 rounded-full bg-white/90 text-stone-600 hover:text-green-700 shadow cursor-pointer"
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(device);
            }}
            aria-label={lang === "vi" ? "Xóa thiết bị" : "Delete device"}
            className="p-2 rounded-full bg-white/90 text-red-500 hover:bg-red-50 shadow cursor-pointer"
          >
            <Trash2 size={15} />
          </button>
        </div>
      )}
      <div className="relative mb-4">
        <DeviceThumb
          src={device.imgSrc}
          alt={name}
          className="h-48 w-full rounded-2xl"
          sizes="(max-width: 640px) 100vw, 350px"
          iconSize={28}
        />
        {categoryLabel && (
          <span className="absolute top-2.5 left-2.5 z-10 bg-white/95 text-green-800 text-[11px] font-bold px-2.5 py-1 rounded-full shadow-sm">
            {categoryLabel}
          </span>
        )}
      </div>
      {device.brand?.name && (
        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-0.5">
          {device.brand.name}
        </div>
      )}
      <h4 className="text-[16px] font-bold text-stone-800 mb-1">{name}</h4>
      <div className="text-[14px] font-bold text-green-700 mb-2">{formatPrice(device.price, lang)}</div>
      {specsLine && (
        <div className="text-[12px] font-semibold text-stone-600 mb-1.5">{specsLine}</div>
      )}
      {shortDesc && shortDesc !== specsLine ? (
        <p className="text-[13px] text-stone-500 line-clamp-2 mb-4">{shortDesc}</p>
      ) : (
        <div className="mb-3" />
      )}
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
