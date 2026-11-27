"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Plus, Pencil, Trash2, X, Check, AlertTriangle, Upload } from "lucide-react";
import { API_BASE_URL, Device, DeviceCategory, formatPrice } from "@/lib/devices";
import { useFocusTrap } from "@/components/products/useFocusTrap";

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { cache: "no-store", ...init, credentials: "include" });
  } catch {
    throw new ApiError(0, "Không thể kết nối tới máy chủ");
  }
  let json: { success?: boolean; message?: string; data?: T } | null = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || json?.success === false) {
    throw new ApiError(res.status, json?.message || `Lỗi ${res.status}`);
  }
  return (json?.data ?? null) as T;
}

const SESSION_MSG = "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.";
const inputCls =
  "w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400";
const labelCls = "block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5";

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

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl flex items-start gap-3 text-xs">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
      <div>{message}</div>
    </div>
  );
}

export default function DevicesAdmin() {
  const [categories, setCategories] = useState<DeviceCategory[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [expired, setExpired] = useState(false);

  // categories
  const [newCatVi, setNewCatVi] = useState("");
  const [newCatEn, setNewCatEn] = useState("");
  const [editCatId, setEditCatId] = useState<string | null>(null);
  const [editCatVi, setEditCatVi] = useState("");
  const [editCatEn, setEditCatEn] = useState("");
  const [catBusy, setCatBusy] = useState(false);
  const [catError, setCatError] = useState("");

  // devices
  const [deviceError, setDeviceError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Device | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const submittingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, modalOpen);

  const load = useCallback(async () => {
    try {
      const [cats, devs] = await Promise.all([
        api<DeviceCategory[]>("/device-categories"),
        api<Device[]>("/devices"),
      ]);
      setCategories(cats ?? []);
      setDevices(devs ?? []);
      setLoadError("");
      setExpired(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setExpired(true);
      else setLoadError(e instanceof Error ? e.message : "Không tải được dữ liệu");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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

  const closeModal = useCallback(() => {
    if (submittingRef.current) return;
    setModalOpen(false);
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [modalOpen, closeModal]);

  const handleApiError = (e: unknown, set: (m: string) => void) => {
    if (e instanceof ApiError && e.status === 401) {
      setExpired(true);
      set(SESSION_MSG);
    } else {
      set(e instanceof Error ? e.message : "Đã xảy ra lỗi");
    }
  };

  // ---- categories ----
  const addCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (catBusy) return;
    setCatBusy(true);
    setCatError("");
    try {
      await api("/device-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nameVi: newCatVi.trim(), nameEn: newCatEn.trim() }),
      });
      setNewCatVi("");
      setNewCatEn("");
      await load();
    } catch (err) {
      handleApiError(err, setCatError);
    } finally {
      setCatBusy(false);
    }
  };

  const saveCategory = async (id: string) => {
    if (catBusy) return;
    setCatBusy(true);
    setCatError("");
    try {
      await api(`/device-categories/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nameVi: editCatVi.trim(), nameEn: editCatEn.trim() }),
      });
      setEditCatId(null);
      await load();
    } catch (err) {
      handleApiError(err, setCatError);
    } finally {
      setCatBusy(false);
    }
  };

  const deleteCategory = async (c: DeviceCategory) => {
    if (catBusy) return;
    if (!confirm(`Xóa danh mục "${c.nameVi}"?`)) return;
    setCatBusy(true);
    setCatError("");
    try {
      await api(`/device-categories/${c._id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      handleApiError(err, setCatError);
    } finally {
      setCatBusy(false);
    }
  };

  // ---- devices ----
  const openAdd = () => {
    setEditing(null);
    setForm({ ...emptyForm, category: categories[0]?._id ?? "" });
    setFile(null);
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (d: Device) => {
    setEditing(d);
    setForm({
      nameVi: d.nameVi,
      nameEn: d.nameEn,
      price: d.price ? String(d.price) : "",
      category: d.category?._id ?? "",
      shortDescVi: d.shortDescVi,
      shortDescEn: d.shortDescEn,
      descriptionVi: d.descriptionVi,
      descriptionEn: d.descriptionEn,
    });
    setFile(null);
    setFormError("");
    setModalOpen(true);
  };

  const setField = (k: keyof FormState) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submitDevice = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!form.nameVi.trim()) return setFormError("Vui lòng nhập tên (tiếng Việt).");
    if (!form.category) return setFormError("Vui lòng chọn danh mục.");
    if (!editing && !file) return setFormError("Vui lòng chọn ảnh thiết bị.");
    const price = form.price.trim();
    if (price && (!/^\d+$/.test(price))) return setFormError("Giá phải là số nguyên không âm.");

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
      await api(editing ? `/devices/${editing._id}` : "/devices", {
        method: editing ? "PUT" : "POST",
        body: fd,
      });
      setModalOpen(false);
      await load();
    } catch (err) {
      handleApiError(err, setFormError);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const deleteDevice = async (d: Device) => {
    if (deletingId) return;
    if (!confirm(`Xóa thiết bị "${d.nameVi}"?`)) return;
    setDeletingId(d._id);
    setDeviceError("");
    try {
      await api(`/devices/${d._id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      handleApiError(err, setDeviceError);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return <div className="text-sm text-stone-400 py-10 text-center">Đang tải...</div>;
  }

  const shownImage = preview ?? editing?.imgSrc ?? null;

  return (
    <div className="space-y-8">
      {expired && <ErrorBox message={SESSION_MSG} />}
      {loadError && <ErrorBox message={loadError} />}

      {/* Categories */}
      <section className="bg-white border border-stone-200/80 rounded-3xl p-6 shadow-sm">
        <h2 className="text-base font-bold text-stone-800 mb-4">Danh mục thiết bị</h2>
        {catError && (
          <div className="mb-4">
            <ErrorBox message={catError} />
          </div>
        )}
        {!expired && categories.length === 0 && (
          <p className="text-xs text-stone-400 mb-4">Chưa có danh mục nào. Hãy tạo danh mục trước khi thêm thiết bị.</p>
        )}
        <ul className="divide-y divide-stone-100 mb-5">
          {categories.map((c) =>
            editCatId === c._id ? (
              <li key={c._id} className="py-2.5 flex flex-wrap items-center gap-2">
                <input className={`${inputCls} flex-1 min-w-[140px]`} value={editCatVi} onChange={(e) => setEditCatVi(e.target.value)} placeholder="Tên (VI)" aria-label="Tên danh mục (VI)" />
                <input className={`${inputCls} flex-1 min-w-[140px]`} value={editCatEn} onChange={(e) => setEditCatEn(e.target.value)} placeholder="Name (EN)" aria-label="Category name (EN)" />
                <button type="button" disabled={catBusy || !editCatVi.trim()} onClick={() => saveCategory(c._id)} className="p-2 rounded-full text-green-700 hover:bg-green-50 disabled:opacity-50 cursor-pointer" aria-label="Lưu">
                  <Check className="w-4 h-4" />
                </button>
                <button type="button" disabled={catBusy} onClick={() => setEditCatId(null)} className="p-2 rounded-full text-stone-400 hover:bg-stone-100 cursor-pointer" aria-label="Hủy">
                  <X className="w-4 h-4" />
                </button>
              </li>
            ) : (
              <li key={c._id} className="py-2.5 flex items-center gap-3 text-sm">
                <span className="font-semibold text-stone-800">{c.nameVi}</span>
                <span className="text-stone-400 text-xs flex-1">{c.nameEn}</span>
                <button type="button" disabled={catBusy} onClick={() => { setEditCatId(c._id); setEditCatVi(c.nameVi); setEditCatEn(c.nameEn); setCatError(""); }} className="p-2 rounded-full text-stone-500 hover:bg-stone-100 disabled:opacity-50 cursor-pointer" aria-label="Sửa danh mục">
                  <Pencil className="w-4 h-4" />
                </button>
                <button type="button" disabled={catBusy} onClick={() => deleteCategory(c)} className="p-2 rounded-full text-red-500 hover:bg-red-50 disabled:opacity-50 cursor-pointer" aria-label="Xóa danh mục">
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ),
          )}
        </ul>
        <form onSubmit={addCategory} className="flex flex-wrap items-center gap-2">
          <input className={`${inputCls} flex-1 min-w-[160px]`} value={newCatVi} onChange={(e) => setNewCatVi(e.target.value)} placeholder="Tên danh mục (VI) *" required />
          <input className={`${inputCls} flex-1 min-w-[160px]`} value={newCatEn} onChange={(e) => setNewCatEn(e.target.value)} placeholder="Category name (EN)" />
          <button type="submit" disabled={catBusy || !newCatVi.trim()} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer transition-all">
            Thêm danh mục
          </button>
        </form>
      </section>

      {/* Devices */}
      <section className="bg-white border border-stone-200/80 rounded-3xl p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4 gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-800">Danh sách thiết bị</h2>
            {categories.length === 0 && !expired && (
              <p className="text-xs text-amber-600 mt-1">Hãy tạo ít nhất một danh mục để thêm thiết bị.</p>
            )}
          </div>
          <button type="button" onClick={openAdd} disabled={categories.length === 0} className="flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer transition-all">
            <Plus className="w-4 h-4" />
            Thêm thiết bị
          </button>
        </div>
        {deviceError && (
          <div className="mb-4">
            <ErrorBox message={deviceError} />
          </div>
        )}
        {devices.length === 0 ? (
          !expired && <p className="text-xs text-stone-400 py-6 text-center">Chưa có thiết bị nào.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-stone-400 border-b border-stone-100">
                  <th className="py-2 pr-3 font-bold">Ảnh</th>
                  <th className="py-2 pr-3 font-bold">Tên</th>
                  <th className="py-2 pr-3 font-bold">Danh mục</th>
                  <th className="py-2 pr-3 font-bold">Giá</th>
                  <th className="py-2 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {devices.map((d) => (
                  <tr key={d._id}>
                    <td className="py-2.5 pr-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={d.imgSrc} alt={d.nameVi} className="w-12 h-12 object-cover rounded-lg bg-stone-100" />
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-stone-800">{d.nameVi}</td>
                    <td className="py-2.5 pr-3 text-stone-500 text-xs">{d.category?.nameVi ?? "—"}</td>
                    <td className="py-2.5 pr-3 text-stone-600 text-xs whitespace-nowrap">{formatPrice(d.price, "vi")}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button type="button" onClick={() => openEdit(d)} disabled={deletingId === d._id} className="p-2 rounded-full text-stone-500 hover:bg-stone-100 disabled:opacity-50 cursor-pointer" aria-label="Sửa thiết bị">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => deleteDevice(d)} disabled={deletingId !== null} className="p-2 rounded-full text-red-500 hover:bg-red-50 disabled:opacity-50 cursor-pointer" aria-label="Xóa thiết bị">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={editing ? "Sửa thiết bị" : "Thêm thiết bị"} className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl">
            <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
              <h3 className="text-lg font-bold text-stone-800">{editing ? "Sửa thiết bị" : "Thêm thiết bị"}</h3>
              <button type="button" onClick={closeModal} disabled={submitting} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer" aria-label="Đóng">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={submitDevice} className="p-8 space-y-5">
              {formError && <ErrorBox message={formError} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Tên (VI) <span className="text-red-500">*</span></label>
                  <input className={inputCls} value={form.nameVi} onChange={setField("nameVi")} required />
                </div>
                <div>
                  <label className={labelCls}>Name (EN)</label>
                  <input className={inputCls} value={form.nameEn} onChange={setField("nameEn")} />
                </div>
                <div>
                  <label className={labelCls}>Danh mục <span className="text-red-500">*</span></label>
                  <select className={inputCls} value={form.category} onChange={setField("category")} required>
                    <option value="" disabled>Chọn danh mục</option>
                    {categories.map((c) => (
                      <option key={c._id} value={c._id}>{c.nameVi}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Giá (VND, 0 = liên hệ)</label>
                  <input className={inputCls} type="number" min={0} step={1} value={form.price} onChange={setField("price")} />
                </div>
                <div>
                  <label className={labelCls}>Mô tả ngắn (VI)</label>
                  <textarea className={inputCls} rows={2} value={form.shortDescVi} onChange={setField("shortDescVi")} />
                </div>
                <div>
                  <label className={labelCls}>Short description (EN)</label>
                  <textarea className={inputCls} rows={2} value={form.shortDescEn} onChange={setField("shortDescEn")} />
                </div>
                <div>
                  <label className={labelCls}>Mô tả chi tiết (VI)</label>
                  <textarea className={inputCls} rows={4} value={form.descriptionVi} onChange={setField("descriptionVi")} />
                </div>
                <div>
                  <label className={labelCls}>Description (EN)</label>
                  <textarea className={inputCls} rows={4} value={form.descriptionEn} onChange={setField("descriptionEn")} />
                </div>
              </div>
              <div>
                <label className={labelCls}>
                  Ảnh {!editing && <span className="text-red-500">*</span>}
                  {editing && <span className="normal-case font-normal"> (để trống để giữ ảnh hiện tại)</span>}
                </label>
                <div className="flex items-center gap-4">
                  {shownImage && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={shownImage} alt="" className="w-20 h-20 object-cover rounded-xl bg-stone-100 border border-stone-200" />
                  )}
                  <label className="flex items-center gap-2 text-xs font-bold text-stone-600 bg-stone-50 border border-dashed border-stone-300 hover:border-green-600 rounded-xl px-4 py-3 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    {file ? file.name : "Chọn ảnh"}
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeModal} disabled={submitting} className="text-xs font-bold text-stone-500 hover:bg-stone-100 px-5 py-2.5 rounded-xl cursor-pointer">
                  Hủy
                </button>
                <button type="submit" disabled={submitting} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer transition-all">
                  {submitting ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Thêm thiết bị"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
