"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { X, Upload } from "lucide-react";
import { Device, DeviceCategory } from "@/lib/devices";
import { ApiError, SESSION_MSG, adminApi } from "@/lib/adminApi";
import { useFocusTrap } from "@/components/products/useFocusTrap";
import { ErrorBox, inputCls, labelCls } from "@/components/products/adminUi";
import ImageCropModal from "@/components/products/ImageCropModal";

interface FormState {
  nameVi: string;
  nameEn: string;
  price: string;
  category: string;
  shortDescVi: string;
  shortDescEn: string;
  descriptionVi: string;
  descriptionEn: string;
}

const emptyForm: FormState = {
  nameVi: "",
  nameEn: "",
  price: "",
  category: "",
  shortDescVi: "",
  shortDescEn: "",
  descriptionVi: "",
  descriptionEn: "",
};

interface Props {
  open: boolean;
  /** null = add a new device, otherwise edit this one. */
  device: Device | null;
  categories: DeviceCategory[];
  onClose(): void;
  onSaved(): void;
  onUnauthorized(): void;
}

export default function DeviceFormModal({ open, device, categories, onClose, onSaved, onUnauthorized }: Props) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [cropSrc, setCropSrc] = useState<File | null>(null);
  const [original, setOriginal] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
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
            nameEn: device.nameEn,
            price: device.price ? String(device.price) : "",
            category: device.category?._id ?? "",
            shortDescVi: device.shortDescVi,
            shortDescEn: device.shortDescEn,
            descriptionVi: device.descriptionVi,
            descriptionEn: device.descriptionEn,
          }
        : emptyForm,
    );
    setFile(null);
    setOriginal(null);
    setCropSrc(null);
    setFormError("");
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

  const close = useCallback(() => {
    if (submittingRef.current) return;
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !cropSrc) close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, close, cropSrc]);

  const setField = (k: keyof FormState) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!form.nameVi.trim()) return setFormError("Vui lòng nhập tên (tiếng Việt).");
    if (!form.category) return setFormError("Vui lòng chọn danh mục.");
    if (!device && !file) return setFormError("Vui lòng chọn ảnh thiết bị.");
    const price = form.price.trim();
    if (price && !/^\d+$/.test(price)) return setFormError("Giá phải là số nguyên không âm.");

    const fd = new FormData();
    fd.append("nameVi", form.nameVi.trim());
    fd.append("nameEn", form.nameEn.trim());
    fd.append("price", price || "0");
    fd.append("category", form.category);
    fd.append("shortDescVi", form.shortDescVi.trim());
    fd.append("shortDescEn", form.shortDescEn.trim());
    fd.append("descriptionVi", form.descriptionVi.trim());
    fd.append("descriptionEn", form.descriptionEn.trim());
    if (file) fd.append("image", file);

    submittingRef.current = true;
    setSubmitting(true);
    setFormError("");
    try {
      await adminApi(device ? `/devices/${device._id}` : "/devices", {
        method: device ? "PUT" : "POST",
        body: fd,
      });
      submittingRef.current = false;
      setSubmitting(false);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setFormError(SESSION_MSG);
        onUnauthorized();
      } else {
        setFormError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!open) return null;
  const shownImage = preview ?? device?.imgSrc ?? null;
  const title = device ? "Sửa thiết bị" : "Thêm thiết bị";

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={title} className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl">
        <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-800">{title}</h3>
          <button type="button" onClick={close} disabled={submitting} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={submit} className="p-8 space-y-5">
          {formError && <ErrorBox message={formError} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="df-nameVi" className={labelCls}>Tên (VI) <span className="text-red-500">*</span></label>
              <input id="df-nameVi" className={inputCls} value={form.nameVi} onChange={setField("nameVi")} required />
            </div>
            <div>
              <label htmlFor="df-nameEn" className={labelCls}>Name (EN)</label>
              <input id="df-nameEn" className={inputCls} value={form.nameEn} onChange={setField("nameEn")} />
            </div>
            <div>
              <label htmlFor="df-category" className={labelCls}>Danh mục <span className="text-red-500">*</span></label>
              <select id="df-category" className={inputCls} value={form.category} onChange={setField("category")} required>
                <option value="" disabled>Chọn danh mục</option>
                {categories.map((c) => (
                  <option key={c._id} value={c._id}>{c.nameVi}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="df-price" className={labelCls}>Giá (VND, 0 = liên hệ)</label>
              <input id="df-price" className={inputCls} type="number" min={0} step={1} value={form.price} onChange={setField("price")} />
            </div>
            <div>
              <label htmlFor="df-shortVi" className={labelCls}>Mô tả ngắn (VI)</label>
              <textarea id="df-shortVi" className={inputCls} rows={2} value={form.shortDescVi} onChange={setField("shortDescVi")} />
            </div>
            <div>
              <label htmlFor="df-shortEn" className={labelCls}>Short description (EN)</label>
              <textarea id="df-shortEn" className={inputCls} rows={2} value={form.shortDescEn} onChange={setField("shortDescEn")} />
            </div>
            <div>
              <label htmlFor="df-descVi" className={labelCls}>Mô tả chi tiết (VI)</label>
              <textarea id="df-descVi" className={inputCls} rows={4} value={form.descriptionVi} onChange={setField("descriptionVi")} />
            </div>
            <div>
              <label htmlFor="df-descEn" className={labelCls}>Description (EN)</label>
              <textarea id="df-descEn" className={inputCls} rows={4} value={form.descriptionEn} onChange={setField("descriptionEn")} />
            </div>
          </div>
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
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (!f) return;
                  setOriginal(f);
                  setCropSrc(f);
                }} />
              </label>
              {original && (
                <button type="button" onClick={() => setCropSrc(original)} className="text-xs font-bold text-green-700 hover:underline cursor-pointer">
                  Cắt lại
                </button>
              )}
            </div>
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
        {cropSrc && (
          <ImageCropModal
            file={cropSrc}
            onCancel={() => setCropSrc(null)}
            onApply={(f) => {
              setFile(f);
              setCropSrc(null);
            }}
          />
        )}
      </div>
    </div>
  );
}
