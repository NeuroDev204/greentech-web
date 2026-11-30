"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Upload, AlertTriangle, Languages, Plus } from "lucide-react";
import { Brand, Device, DeviceCategory, formatPrice, formatVnd } from "@/lib/devices";
import { ApiError, ApiWarning, apiRequest } from "@/lib/api";
import { composeBatteryName, composeInverterName } from "@/lib/inverterName";
import { salePrice } from "@/lib/pricing";
import { resizeImage } from "@/lib/resizeImage";
import { uploadImage } from "@/lib/uploadImage";
import { useFocusTrap } from "@/components/products/useFocusTrap";
import { useNotify } from "@/components/ui/NotifyProvider";
import { inputCls, labelCls } from "@/components/products/adminUi";

interface FormState {
  nameVi: string;
  modelCode: string;
  costPrice: string;
  category: string;
  brand: string;
  powerKw: string;
  phase: string;
  inverterType: string;
  capacityKwh: string;
  voltageV: string;
  batteryType: string;
  dodPercent: string;
  shortDescVi: string;
  descriptionVi: string;
}

const emptyForm: FormState = {
  nameVi: "",
  modelCode: "",
  costPrice: "",
  category: "",
  brand: "",
  powerKw: "",
  phase: "",
  inverterType: "",
  capacityKwh: "",
  voltageV: "",
  batteryType: "",
  dodPercent: "",
  shortDescVi: "",
  descriptionVi: "",
};

// server field name -> input element id (used to focus the first invalid input)
const FIELD_IDS: Record<string, string> = {
  nameVi: "df-nameVi",
  modelCode: "df-modelCode",
  category: "df-category",
  brand: "df-brand",
  costPrice: "df-costPrice",
  powerKw: "df-powerKw",
  phase: "df-phase",
  inverterType: "df-inverterType",
  capacityKwh: "df-capacityKwh",
  voltageV: "df-voltageV",
  batteryType: "df-batteryType",
  dodPercent: "df-dodPercent",
  shortDescVi: "df-shortVi",
  descriptionVi: "df-descVi",
  image: "df-image",
};

interface Props {
  open: boolean;
  /** null = add a new device, otherwise edit this one. */
  device: Device | null;
  categories: DeviceCategory[];
  brands: Brand[];
  onBrandCreated(brand: Brand): void;
  onClose(): void;
  /** The device was saved: close the form and refresh the list. */
  onSaved(): void;
  /** English text changed after the form was closed (Retranslate button on a toast): refresh the list. */
  onRetranslated(): void;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id + "-error"} role="alert" className="mt-1 pl-0.5 text-[11px] font-semibold text-red-600">
      {message}
    </p>
  );
}

export default function DeviceFormModal({
  open,
  device,
  categories,
  brands,
  onBrandCreated,
  onClose,
  onSaved,
  onRetranslated,
}: Props) {
  const notify = useNotify();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [english, setEnglish] = useState<Device | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retranslating, setRetranslating] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [addingBrand, setAddingBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState("");
  const [brandSaving, setBrandSaving] = useState(false);
  const [brandError, setBrandError] = useState("");
  const submittingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  // (re)initialise the form whenever the modal opens for a device (or for a new one)
  useEffect(() => {
    if (!open) return;
    setForm(
      device
        ? {
            nameVi: device.nameVi,
            modelCode: device.modelCode ?? "",
            costPrice: device.costPrice !== null && device.costPrice !== undefined ? String(device.costPrice) : "",
            category: device.category?._id ?? "",
            brand: device.brand?._id ?? "",
            powerKw: device.specs ? String(device.specs.powerKw) : "",
            phase: device.specs?.phase ?? "",
            inverterType: device.specs?.inverterType ?? "",
            capacityKwh: device.batterySpecs ? String(device.batterySpecs.capacityKwh) : "",
            voltageV: device.batterySpecs ? String(device.batterySpecs.voltageV) : "",
            batteryType: device.batterySpecs?.batteryType ?? "",
            dodPercent: device.batterySpecs?.dodPercent != null ? String(device.batterySpecs.dodPercent) : "",
            shortDescVi: device.shortDescVi,
            descriptionVi: device.descriptionVi,
          }
        : emptyForm,
    );
    setEnglish(device);
    setFile(null);
    setFieldErrors({});
    setAddingBrand(false);
    setNewBrandName("");
    setBrandError("");
  }, [open, device]);

  // object URL for the chosen image; revoked on change/unmount
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // focus the first invalid input after errors appear
  useEffect(() => {
    const first = Object.keys(fieldErrors).find((k) => FIELD_IDS[k]);
    if (first) document.getElementById(FIELD_IDS[first])?.focus();
  }, [fieldErrors]);

  const close = useCallback(() => {
    if (submittingRef.current) return;
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c._id === form.category) ?? null,
    [categories, form.category],
  );
  const isInverter = selectedCategory?.specType === "inverter";
  const isBattery = selectedCategory?.specType === "battery";
  const categoryMarkup = selectedCategory?.markup;

  const setField = (k: keyof FormState) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setFieldErrors((errs) => (errs[k] ? { ...errs, [k]: "" } : errs));
  };

  const createBrand = async () => {
    const trimmed = newBrandName.trim();
    if (!trimmed) {
      setBrandError("Vui lòng nhập tên hãng.");
      return;
    }
    if (brandSaving) return;
    setBrandSaving(true);
    setBrandError("");
    try {
      const res = await apiRequest<Brand>("/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      onBrandCreated(res.data);
      setForm((f) => ({ ...f, brand: res.data._id }));
      setFieldErrors((errs) => (errs.brand ? { ...errs, brand: "" } : errs));
      setAddingBrand(false);
      setNewBrandName("");
      notify.success(`Đã thêm hãng "${res.data.name}".`);
    } catch (err) {
      if (err instanceof ApiError && err.fields.name) {
        setBrandError(err.fields.name);
      } else if (err instanceof ApiError && err.code === "CONFLICT") {
        setBrandError(err.message || "Hãng này đã tồn tại.");
      } else {
        notify.error(err);
      }
    } finally {
      setBrandSaving(false);
    }
  };

  const retranslateById = useCallback(
    async (id: string): Promise<Device | null> => {
      try {
        const res = await apiRequest<Device>("/devices/" + id + "/translate", { method: "POST" });
        const failed = res.warnings.find((w) => w.code === "TRANSLATION_FAILED");
        if (failed) {
          notify.warn(failed.message, { label: "Dịch lại", run: () => void retranslateById(id) });
        } else {
          notify.success("Đã dịch lại sang tiếng Anh.");
        }
        onRetranslated();
        return res.data;
      } catch (err) {
        notify.error(err, { onRetry: () => void retranslateById(id) });
        return null;
      }
    },
    [notify, onRetranslated],
  );

  const retranslateHere = async () => {
    if (!device || retranslating) return;
    setRetranslating(true);
    const updated = await retranslateById(device._id);
    if (updated) setEnglish(updated);
    setRetranslating(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const errors: Record<string, string> = {};
    if (!isInverter && !isBattery && !form.nameVi.trim()) errors.nameVi = "Vui lòng nhập tên thiết bị.";
    if ((isInverter || isBattery) && !form.modelCode.trim()) errors.modelCode = "Vui lòng nhập mã sản phẩm.";
    if (!form.category) errors.category = "Vui lòng chọn danh mục.";
    if (!form.brand) errors.brand = "Vui lòng chọn hãng.";
    if (!device && !file) errors.image = "Vui lòng chọn ảnh thiết bị.";
    const costPrice = form.costPrice.trim();
    if (costPrice && !/^\d+$/.test(costPrice)) {
      errors.costPrice = "Giá nhập phải là số nguyên không âm.";
    }
    if (isInverter) {
      const powerRaw = form.powerKw.trim().replace(",", ".");
      const powerNum = Number(powerRaw);
      if (!form.powerKw.trim()) {
        errors.powerKw = "Vui lòng nhập công suất (kW).";
      } else if (!Number.isFinite(powerNum) || powerNum < 0.01 || powerNum > 999999.99) {
        errors.powerKw = "Công suất phải từ 0.01 đến 999.999,99 kW.";
      }
      if (!form.phase.trim()) errors.phase = "Vui lòng nhập số pha.";
      if (!form.inverterType.trim()) errors.inverterType = "Vui lòng nhập loại biến tần.";
    }
    if (isBattery) {
      const num = (s: string) => Number(s.trim().replace(",", "."));
      const cap = num(form.capacityKwh);
      if (!form.capacityKwh.trim() || !Number.isFinite(cap) || cap < 0.01 || cap > 999999.99) errors.capacityKwh = "Dung lượng phải từ 0.01 đến 999.999,99 kWh.";
      const volt = num(form.voltageV);
      if (!form.voltageV.trim() || !Number.isFinite(volt) || volt < 0.1 || volt > 9999999.9) errors.voltageV = "Điện áp phải từ 0.1 đến 9.999.999,9 V.";
      if (!form.batteryType.trim()) errors.batteryType = "Vui lòng nhập loại pin.";
      const dod = num(form.dodPercent);
      if (form.dodPercent.trim() && (!Number.isFinite(dod) || dod <= 0 || dod > 100)) errors.dodPercent = "DoD phải lớn hơn 0 và tối đa 100%.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const fd = new FormData();
    fd.append("nameVi", form.nameVi.trim());
    fd.append("category", form.category);
    fd.append("brand", form.brand);
    fd.append("costPrice", costPrice);
    if (isInverter) {
      fd.append("modelCode", form.modelCode.trim());
      fd.append("powerKw", form.powerKw.trim().replace(",", "."));
      fd.append("phase", form.phase.trim());
      fd.append("inverterType", form.inverterType.trim());
    }
    if (isBattery) {
      fd.append("modelCode", form.modelCode.trim());
      fd.append("capacityKwh", form.capacityKwh.trim().replace(",", "."));
      fd.append("voltageV", form.voltageV.trim().replace(",", "."));
      fd.append("batteryType", form.batteryType.trim());
      fd.append("dodPercent", form.dodPercent.trim().replace(",", "."));
    }
    fd.append("shortDescVi", form.shortDescVi.trim());
    fd.append("descriptionVi", form.descriptionVi.trim());

    submittingRef.current = true;
    setSubmitting(true);
    setFieldErrors({});
    try {
      if (file) fd.append("imageUrl", await uploadImage(file, "devices"));
      const res = await apiRequest<Device>(device ? "/devices/" + device._id : "/devices", {
        method: device ? "PUT" : "POST",
        body: fd,
        timeoutMs: 60000, // image upload + translation
      });
      submittingRef.current = false;
      setSubmitting(false);
      const failed: ApiWarning | undefined = res.warnings.find((w) => w.code === "TRANSLATION_FAILED");
      if (failed) {
        notify.warn(failed.message, { label: "Dịch lại", run: () => void retranslateById(res.data._id) });
      } else {
        notify.success("Đã lưu thiết bị.");
      }
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) {
        setFieldErrors(err.fields);
      } else {
        notify.error(err);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!open) return null;
  const shownImage = preview ?? device?.imgSrc ?? null;
  const title = device ? "Sửa thiết bị" : "Thêm thiết bị";
  const invalid = (k: string) => (fieldErrors[k] ? true : undefined);
  const describedBy = (k: string) => (fieldErrors[k] ? FIELD_IDS[k] + "-error" : undefined);
  const enText = (v?: string) => (v && v.trim() ? v : <span className="text-stone-400">Chưa có bản dịch</span>);

  const trimmedCost = form.costPrice.trim();
  const validCost = trimmedCost !== "" && /^\d+$/.test(trimmedCost) ? Number(trimmedCost) : null;
  const estimatedSale =
    validCost !== null && categoryMarkup !== undefined ? salePrice(validCost, categoryMarkup) : null;

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={title} className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl my-8">
        <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-800">{title}</h3>
          <button type="button" onClick={close} disabled={submitting} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={submit} className="p-8 space-y-5 max-h-[82vh] overflow-y-auto" noValidate>
          <p className="text-[12px] text-stone-500 bg-green-50 border border-green-100 rounded-xl px-4 py-2.5">
            Chỉ cần nhập tiếng Việt — hệ thống tự dịch sang tiếng Anh khi lưu.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isInverter || isBattery ? (
              <div className="sm:col-span-2">
                <label htmlFor="df-modelCode" className={labelCls}>Mã sản phẩm <span className="text-red-500">*</span></label>
                <input id="df-modelCode" className={inputCls} value={form.modelCode} onChange={setField("modelCode")} placeholder={isBattery ? "VD: ET10" : "VD: SUN-5K-G05P1-EU-AM2"} aria-invalid={invalid("modelCode")} aria-describedby={describedBy("modelCode")} />
                <FieldError id="df-modelCode" message={fieldErrors.modelCode} />
                <p className="mt-1.5 pl-0.5 text-[12px] text-stone-500">
                  Tên hiển thị (tự ghép):{" "}
                  <span className="font-semibold text-stone-700">
                    {isBattery
                      ? composeBatteryName(brands.find((b) => b._id === form.brand)?.name ?? "", form.capacityKwh, form.modelCode)
                      : composeInverterName(form.inverterType, brands.find((b) => b._id === form.brand)?.name ?? "", form.powerKw, form.modelCode)}
                  </span>
                </p>
              </div>
            ) : (
              <div className="sm:col-span-2">
                <label htmlFor="df-nameVi" className={labelCls}>Tên thiết bị <span className="text-red-500">*</span></label>
                <input id="df-nameVi" className={inputCls} value={form.nameVi} onChange={setField("nameVi")} aria-invalid={invalid("nameVi")} aria-describedby={describedBy("nameVi")} />
                <FieldError id="df-nameVi" message={fieldErrors.nameVi} />
              </div>
            )}
            <div>
              <label htmlFor="df-category" className={labelCls}>Danh mục <span className="text-red-500">*</span></label>
              <select id="df-category" className={inputCls} value={form.category} onChange={setField("category")} aria-invalid={invalid("category")} aria-describedby={describedBy("category")}>
                <option value="" disabled>Chọn danh mục</option>
                {categories.map((c) => (
                  <option key={c._id} value={c._id}>{c.nameVi}</option>
                ))}
              </select>
              <FieldError id="df-category" message={fieldErrors.category} />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="df-brand" className="text-[11px] font-bold text-stone-500 uppercase tracking-wider pl-0.5">
                  Hãng <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAddingBrand((v) => !v);
                    setBrandError("");
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-green-700 hover:text-green-800 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Thêm hãng
                </button>
              </div>
              <select id="df-brand" className={inputCls} value={form.brand} onChange={setField("brand")} aria-invalid={invalid("brand")} aria-describedby={describedBy("brand")}>
                <option value="" disabled>Chọn hãng</option>
                {brands.map((b) => (
                  <option key={b._id} value={b._id}>{b.name}</option>
                ))}
              </select>
              <FieldError id="df-brand" message={fieldErrors.brand} />
              {addingBrand && (
                <div className="mt-2 p-2.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newBrandName}
                      onChange={(e) => {
                        setNewBrandName(e.target.value);
                        setBrandError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void createBrand();
                        }
                      }}
                      placeholder="Tên hãng mới..."
                      aria-label="Tên hãng mới"
                      className={inputCls + " flex-1 py-1.5"}
                    />
                    <button
                      type="button"
                      onClick={() => void createBrand()}
                      disabled={brandSaving}
                      className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      {brandSaving ? "..." : "Lưu"}
                    </button>
                  </div>
                  {brandError && <p role="alert" className="text-[11px] font-semibold text-red-600">{brandError}</p>}
                </div>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="df-costPrice" className={labelCls}>Giá nhập (VNĐ, để trống = Liên hệ báo giá)</label>
              <input id="df-costPrice" className={inputCls} type="number" min={0} step={1} value={form.costPrice} onChange={setField("costPrice")} aria-invalid={invalid("costPrice")} aria-describedby={describedBy("costPrice")} />
              <FieldError id="df-costPrice" message={fieldErrors.costPrice} />
              <div className="mt-1.5 text-[12px] text-stone-600 bg-stone-50 border border-stone-200/80 rounded-xl px-3.5 py-2">
                {estimatedSale !== null && categoryMarkup !== undefined ? (
                  <>
                    <span className="font-bold text-green-700">
                      Giá bán dự kiến:{" "}
                      {estimatedSale === 0
                        ? `${formatVnd(0)} — ${formatPrice(0, "vi")}`
                        : formatVnd(estimatedSale)}
                    </span>{" "}
                    <span className="text-stone-500">
                      (= giá nhập {formatVnd(validCost!)} + {categoryMarkup}%, làm tròn lên hàng chục ngàn)
                    </span>
                  </>
                ) : categoryMarkup === undefined ? (
                  <span className="text-stone-500">
                    {selectedCategory
                      ? "Đang tải khoản cộng danh mục..."
                      : "Chọn danh mục để xem giá bán dự kiến (= giá nhập + khoản cộng %, làm tròn lên hàng chục ngàn)."}
                  </span>
                ) : (
                  <span className="text-stone-500">
                    Chưa nhập giá → hiển thị &quot;Liên hệ báo giá&quot; (khoản cộng danh mục hiện tại: {categoryMarkup}%)
                  </span>
                )}
              </div>
            </div>

            {isInverter && (
              <>
                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-green-50/50 border border-green-200/70">
                  <div>
                    <label htmlFor="df-powerKw" className={labelCls}>Công suất (kW) <span className="text-red-500">*</span></label>
                    <input
                      id="df-powerKw"
                      className={inputCls}
                      type="text"
                      inputMode="decimal"
                      placeholder="VD: 5 hoặc 6.5"
                      value={form.powerKw}
                      onChange={setField("powerKw")}
                      aria-invalid={invalid("powerKw")}
                      aria-describedby={describedBy("powerKw")}
                    />
                    <FieldError id="df-powerKw" message={fieldErrors.powerKw} />
                  </div>
                  <div>
                    <label htmlFor="df-phase" className={labelCls}>Pha <span className="text-red-500">*</span></label>
                    <input
                      id="df-phase"
                      className={inputCls}
                      list="df-phase-options"
                      placeholder="VD: 1 pha, 3 pha"
                      value={form.phase}
                      onChange={setField("phase")}
                      aria-invalid={invalid("phase")}
                      aria-describedby={describedBy("phase")}
                    />
                    <datalist id="df-phase-options">
                      <option value="1 pha" />
                      <option value="3 pha" />
                      <option value="3 pha áp thấp" />
                      <option value="3 pha áp cao" />
                    </datalist>
                    <FieldError id="df-phase" message={fieldErrors.phase} />
                  </div>
                  <div>
                    <label htmlFor="df-inverterType" className={labelCls}>Loại inverter <span className="text-red-500">*</span></label>
                    <input
                      id="df-inverterType"
                      className={inputCls}
                      list="df-type-options"
                      placeholder="VD: Hòa lưới, Hybrid"
                      value={form.inverterType}
                      onChange={setField("inverterType")}
                      aria-invalid={invalid("inverterType")}
                      aria-describedby={describedBy("inverterType")}
                    />
                    <datalist id="df-type-options">
                      <option value="Hòa lưới" />
                      <option value="Hybrid" />
                      <option value="Hybrid tích hợp pin" />
                      <option value="Off-grid" />
                    </datalist>
                    <FieldError id="df-inverterType" message={fieldErrors.inverterType} />
                  </div>
                </div>
              </>
            )}

            {isBattery && (
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-green-50/50 border border-green-200/70">
                {(
                  [
                    ["capacityKwh", "Dung lượng (kWh)", "VD: 10.24", true, "decimal"],
                    ["voltageV", "Điện áp (V)", "VD: 204.8", true, "decimal"],
                    ["batteryType", "Loại pin", "VD: LFP", true, "text"],
                    ["dodPercent", "DoD (%)", "VD: 95", false, "decimal"],
                  ] as const
                ).map(([key, label, placeholder, required, mode]) => (
                  <div key={key}>
                    <label htmlFor={"df-" + key} className={labelCls}>
                      {label} {required && <span className="text-red-500">*</span>}
                    </label>
                    <input
                      id={"df-" + key}
                      className={inputCls}
                      type="text"
                      inputMode={mode}
                      placeholder={placeholder}
                      value={form[key]}
                      onChange={setField(key)}
                      aria-invalid={invalid(key)}
                      aria-describedby={describedBy(key)}
                    />
                    <FieldError id={"df-" + key} message={fieldErrors[key]} />
                  </div>
                ))}
              </div>
            )}

            <div>
              <label htmlFor="df-shortVi" className={labelCls}>Mô tả ngắn</label>
              <textarea id="df-shortVi" className={inputCls} rows={3} value={form.shortDescVi} onChange={setField("shortDescVi")} aria-invalid={invalid("shortDescVi")} aria-describedby={describedBy("shortDescVi")} />
              <FieldError id="df-shortVi" message={fieldErrors.shortDescVi} />
            </div>
            <div>
              <label htmlFor="df-descVi" className={labelCls}>Mô tả chi tiết</label>
              <textarea id="df-descVi" className={inputCls} rows={3} value={form.descriptionVi} onChange={setField("descriptionVi")} aria-invalid={invalid("descriptionVi")} aria-describedby={describedBy("descriptionVi")} />
              <FieldError id="df-descVi" message={fieldErrors.descriptionVi} />
            </div>
          </div>

          {device && english && (
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 space-y-2 text-[12px] text-stone-600">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-stone-700 uppercase tracking-wider text-[11px]">Bản tiếng Anh (tự dịch)</span>
                <div className="flex items-center gap-2">
                  {english.enStatus === "failed" && (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Chưa dịch được
                    </span>
                  )}
                  <button type="button" onClick={retranslateHere} disabled={retranslating || submitting} className="inline-flex items-center gap-1.5 bg-white border border-stone-200 hover:border-green-600 hover:text-green-700 rounded-full px-3 py-1 font-bold disabled:opacity-50 cursor-pointer">
                    <Languages className="w-3.5 h-3.5" />
                    {retranslating ? "Đang dịch..." : "Dịch lại"}
                  </button>
                </div>
              </div>
              <p><span className="font-semibold">Tên:</span> {enText(english.nameEn)}</p>
              <p><span className="font-semibold">Mô tả ngắn:</span> {enText(english.shortDescEn)}</p>
              <p><span className="font-semibold">Mô tả chi tiết:</span> {enText(english.descriptionEn)}</p>
            </div>
          )}

          <div>
            <span className={labelCls}>
              Ảnh {!device && <span className="text-red-500">*</span>}
              {device && <span className="normal-case font-normal"> (để trống để giữ ảnh hiện tại)</span>}
            </span>
            <div className="flex items-center gap-4">
              {shownImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shownImage} alt="" className="w-20 h-20 object-cover rounded-xl bg-stone-100 border border-stone-200" />
              )}
              <label className="flex items-center gap-2 text-xs font-bold text-stone-600 bg-stone-50 border border-dashed border-stone-300 hover:border-green-600 rounded-xl px-4 py-3 cursor-pointer">
                <Upload className="w-4 h-4" />
                {file ? file.name : "Chọn ảnh"}
                <input id="df-image" type="file" accept="image/*" className="sr-only" aria-invalid={invalid("image")} aria-describedby={describedBy("image")} onChange={async (e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  setFile(f ? await resizeImage(f) : null);
                  setFieldErrors((errs) => (errs.image ? { ...errs, image: "" } : errs));
                }} />
              </label>
            </div>
            <FieldError id="df-image" message={fieldErrors.image} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={close} disabled={submitting} className="text-xs font-bold text-stone-500 hover:bg-stone-100 px-5 py-2.5 rounded-xl cursor-pointer">
              Hủy
            </button>
            <button type="submit" disabled={submitting} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer transition-all">
              {submitting ? "Đang lưu..." : device ? "Lưu thay đổi" : "Thêm thiết bị"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
