"use client";

import { AlertTriangle, Eye, Pencil, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Device, formatCostPrice, formatPrice } from "@/lib/devices";
import {
  getDeviceCategoryName,
  getDeviceDisplayName,
  getDeviceShortDesc,
} from "@/lib/deviceCatalog";
import DeviceThumb from "./DeviceThumb";

interface DeviceTableProps {
  devices: Device[];
  /** Zero-based position of the first row in the whole result (so STT continues across pages). */
  startIndex: number;
  onPreview: (device: Device) => void;
  onEdit: (device: Device) => void;
  onDelete: (device: Device) => void;
}

export default function DeviceTable({
  devices,
  startIndex,
  onPreview,
  onEdit,
  onDelete,
}: DeviceTableProps) {
  const { lang } = useI18n();

  return (
    <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1180px] border-collapse">
          <thead>
            <tr className="bg-[#faf9f5] border-b border-stone-200 text-left text-[12px] font-bold uppercase tracking-wider text-stone-500">
              <th className="py-3.5 px-4 w-14 text-center">{lang === "vi" ? "STT" : "#"}</th>
              <th className="py-3.5 px-4 w-36">{lang === "vi" ? "Danh mục" : "Category"}</th>
              <th className="py-3.5 px-4 w-32">{lang === "vi" ? "Hãng" : "Brand"}</th>
              <th className="py-3.5 px-4 w-56">{lang === "vi" ? "Tên sản phẩm" : "Product"}</th>
              <th className="py-3.5 px-4 w-20">{lang === "vi" ? "Ảnh" : "Image"}</th>
              <th className="py-3.5 px-4 w-28 text-right">{lang === "vi" ? "Công suất / Dung lượng" : "Power / Capacity"}</th>
              <th className="py-3.5 px-4 w-28">{lang === "vi" ? "Pha / Điện áp" : "Phase / Voltage"}</th>
              <th className="py-3.5 px-4 w-28">{lang === "vi" ? "Loại" : "Type"}</th>
              <th className="py-3.5 px-4">{lang === "vi" ? "Mô tả ngắn" : "Short description"}</th>
              <th className="py-3.5 px-4 w-36 text-right">{lang === "vi" ? "Giá nhập" : "Cost price"}</th>
              <th className="py-3.5 px-4 w-36 text-right">{lang === "vi" ? "Giá bán" : "Sale price"}</th>
              <th className="py-3.5 px-4 w-32 text-right">{lang === "vi" ? "Thao tác" : "Actions"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 text-[14px]">
            {devices.map((device, index) => {
              const name = getDeviceDisplayName(device, lang);
              const shortDesc = getDeviceShortDesc(device, lang);
              const categoryName = getDeviceCategoryName(device, lang);

              return (
                <tr key={device._id} className="hover:bg-[#fbfaf6] transition-colors">
                  <td className="py-3.5 px-4 text-center font-bold text-stone-500">{startIndex + index + 1}</td>
                  <td className="py-3.5 px-4">
                    <span className="inline-block bg-green-100 text-green-800 text-[12px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">
                      {categoryName}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-semibold text-stone-700 whitespace-nowrap">
                    {device.brand?.name || "—"}
                  </td>
                  <td className="py-3.5 px-4 font-bold text-stone-900">
                    {name}
                    {device.enStatus === "failed" && (
                      <AlertTriangle
                        size={14}
                        className="inline-block ml-1.5 -mt-0.5 text-amber-600"
                        aria-label={lang === "vi" ? "Chưa dịch được sang tiếng Anh" : "English translation missing"}
                      >
                        <title>{lang === "vi" ? "Chưa dịch được sang tiếng Anh" : "English translation missing"}</title>
                      </AlertTriangle>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <DeviceThumb
                      src={device.imgSrc}
                      alt={name}
                      className="w-14 h-14 rounded-xl border border-stone-200"
                      sizes="56px"
                      iconSize={20}
                    />
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-stone-700 whitespace-nowrap">
                    {device.specs ? `${device.specs.powerKw} kW` : device.batterySpecs ? `${device.batterySpecs.capacityKwh} kWh` : "—"}
                  </td>
                  <td className="py-3.5 px-4 text-stone-600 whitespace-nowrap">
                    {device.specs?.phase || (device.batterySpecs?.voltageV ? `${device.batterySpecs.voltageV} V` : "—")}
                  </td>
                  <td className="py-3.5 px-4 text-stone-600 whitespace-nowrap">
                    {device.specs?.inverterType || device.batterySpecs?.batteryType || "—"}
                  </td>
                  <td className="py-3.5 px-4 text-stone-600 max-w-xs">
                    <p className="line-clamp-2 leading-snug">{shortDesc}</p>
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-stone-700 whitespace-nowrap">
                    {formatCostPrice(device.costPrice)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-bold text-green-700 whitespace-nowrap">
                    {formatPrice(device.price, lang)}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPreview(device)}
                        title={lang === "vi" ? "Xem trước" : "Preview"}
                        aria-label={lang === "vi" ? `Xem trước ${name}` : `Preview ${name}`}
                        className="w-8 h-8 rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(device)}
                        title={lang === "vi" ? "Sửa" : "Edit"}
                        aria-label={lang === "vi" ? `Sửa ${name}` : `Edit ${name}`}
                        className="w-8 h-8 rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-green-50 hover:text-green-700 hover:border-green-200 inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(device)}
                        title={lang === "vi" ? "Xoá" : "Delete"}
                        aria-label={lang === "vi" ? `Xoá ${name}` : `Delete ${name}`}
                        className="w-8 h-8 rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-3 bg-[#faf9f5] border-t border-stone-200 flex flex-wrap items-center justify-end gap-2 text-[13px] text-stone-500">
        <span>
          {lang === "vi"
            ? "Bấm biểu tượng mắt để xem trước như khách hàng"
            : "Click the eye icon to preview as a customer"}
        </span>
      </div>
    </div>
  );
}
