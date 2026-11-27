"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { X, Upload, AlertTriangle, Languages } from "lucide-react";
import { Device, DeviceCategory } from "@/lib/devices";
import { ApiError, ApiWarning, apiRequest } from "@/lib/api";
import { resizeImage } from "@/lib/resizeImage";
import { useFocusTrap } from "@/components/products/useFocusTrap";
import { useNotify } from "@/components/ui/NotifyProvider";
import { inputCls, labelCls } from "@/components/products/adminUi";

interface FormState {
  nameVi: string;
  price: string;
  category: string;
  shortDescVi: string;
  descriptionVi: string;
}

const emptyForm: FormState = { nameVi: "", price: "", category: "", shortDescVi: "", descriptionVi: "" };

// server field name -> input element id (used to focus the first invalid input)
const FIELD_IDS: Record<string, string> = {
  nameVi: "df-nameVi",
  category: "df-category",
  price: "df-price",
  shortDescVi: "df-shortVi",
  descriptionVi: "df-descVi",
  image: "df-image",
};

interface Props {
  open: boolean;
  /** null = add a new device, otherwise edit this one. */
  device: Device | null;
  categories: DeviceCategory[];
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

export default function DeviceFormModal({ open, device, categories, onClose, onSaved, onRetranslated }: Props) {
  const notify = useNotify();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [english, setEnglish] = useState<Device | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retranslating, setRetranslating] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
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
            price: device.price ? String(device.price) : "",
            category: device.category?._id ?? "",
            shortDescVi: device.shortDescVi,
            descriptionVi: device.descriptionVi,
          }
        : emptyForm,
    );
    setEnglish(device);
    setFile(null);
    setFieldErrors({});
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

  const setField = (k: keyof FormState) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setFieldErrors((errs) => (errs[k] ? { ...errs, [k]: "" } : errs));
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
    if (!form.nameVi.trim()) errors.nameVi = "Vui lòng nhập tên thiết bị.";
    if (!form.category) errors.category = "Vui lòng chọn danh mục.";
    if (!device && !file) errors.image = "Vui lòng chọn ảnh thiết bị.";
    const price = form.price.trim();
    if (price && !/^\d+$/.test(price)) errors.price = "Giá phải là số nguyên không âm.";
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const fd = new FormData();
    fd.append("nameVi", form.nameVi.trim());
    fd.append("price", price || "0");
    fd.append("category", form.category);
    fd.append("shortDescVi", form.shortDescVi.trim());
    fd.append("descriptionVi", form.descriptionVi.trim());
    if (file) fd.append("image", file);

    submittingRef.current = true;
    setSubmitting(true);
    setFieldErrors({});
    try {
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

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={title} className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl">
        <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-800">{title}</h3>
          <button type="button" onClick={close} disabled={submitting} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={submit} className="p-8 space-y-5" noValidate>
          <p className="text-[12px] text-stone-500 bg-green-50 border border-green-100 rounded-xl px-4 py-2.5">
            Chỉ cần nhập tiếng Việt — hệ thống tự dịch sang tiếng Anh khi lưu.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="df-nameVi" className={labelCls}>Tên thiết bị <span className="text-red-500">*</span></label>
              <input id="df-nameVi" className={inputCls} value={form.nameVi} onChange={setField("nameVi")} aria-invalid={invalid("nameVi")} aria-describedby={describedBy("nameVi")} />
              <FieldError id="df-nameVi" message={fieldErrors.nameVi} />
            </div>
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
              <label htmlFor="df-price" className={labelCls}>Giá (VND, 0 = liên hệ)</label>
              <input id="df-price" className={inputCls} type="number" min={0} step={1} value={form.price} onChange={setField("price")} aria-invalid={invalid("price")} aria-describedby={describedBy("price")} />
              <FieldError id="df-price" message={fieldErrors.price} />
            </div>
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
