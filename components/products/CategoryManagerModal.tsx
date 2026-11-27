"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Trash2, X, Check } from "lucide-react";
import { DeviceCategory } from "@/lib/devices";
import { ApiError, SESSION_MSG, adminApi } from "@/lib/adminApi";
import { useFocusTrap } from "@/components/products/useFocusTrap";
import { ErrorBox, inputCls } from "@/components/products/adminUi";

interface Props {
  open: boolean;
  categories: DeviceCategory[];
  onClose(): void;
  /** Called after every successful add / rename / delete so the parent can refetch. */
  onChanged(): void;
  onUnauthorized(): void;
}

export default function CategoryManagerModal({ open, categories, onClose, onChanged, onUnauthorized }: Props) {
  const [newVi, setNewVi] = useState("");
  const [newEn, setNewEn] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editVi, setEditVi] = useState("");
  const [editEn, setEditEn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    setNewVi("");
    setNewEn("");
    setEditId(null);
    setError("");
  }, [open]);

  const close = useCallback(() => {
    if (busyRef.current) return;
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

  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError(SESSION_MSG);
        onUnauthorized();
      } else {
        setError(err instanceof Error ? err.message : "Đã xảy ra lỗi");
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await adminApi("/device-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nameVi: newVi.trim(), nameEn: newEn.trim() }),
      });
      setNewVi("");
      setNewEn("");
    });
  };

  const save = (id: string) =>
    run(async () => {
      await adminApi(`/device-categories/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nameVi: editVi.trim(), nameEn: editEn.trim() }),
      });
      setEditId(null);
    });

  const remove = (c: DeviceCategory) => {
    if (!confirm(`Xóa danh mục "${c.nameVi}"?`)) return;
    run(async () => {
      await adminApi(`/device-categories/${c._id}`, { method: "DELETE" });
    });
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Quản lý danh mục" className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-xl overflow-hidden shadow-2xl">
        <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-800">Quản lý danh mục</h3>
          <button type="button" onClick={close} disabled={busy} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-8 space-y-5">
          {error && <ErrorBox message={error} />}
          {categories.length === 0 && <p className="text-xs text-stone-400">Chưa có danh mục nào. Hãy tạo danh mục trước khi thêm thiết bị.</p>}
          <ul className="divide-y divide-stone-100">
            {categories.map((c) =>
              editId === c._id ? (
                <li key={c._id} className="py-2.5 flex flex-wrap items-center gap-2">
                  <input className={`${inputCls} flex-1 min-w-[140px]`} value={editVi} onChange={(e) => setEditVi(e.target.value)} placeholder="Tên (VI)" aria-label="Tên danh mục (VI)" />
                  <input className={`${inputCls} flex-1 min-w-[140px]`} value={editEn} onChange={(e) => setEditEn(e.target.value)} placeholder="Name (EN)" aria-label="Category name (EN)" />
                  <button type="button" disabled={busy || !editVi.trim()} onClick={() => save(c._id)} className="p-2 rounded-full text-green-700 hover:bg-green-50 disabled:opacity-50 cursor-pointer" aria-label="Lưu">
                    <Check className="w-4 h-4" />
                  </button>
                  <button type="button" disabled={busy} onClick={() => setEditId(null)} className="p-2 rounded-full text-stone-400 hover:bg-stone-100 cursor-pointer" aria-label="Hủy">
                    <X className="w-4 h-4" />
                  </button>
                </li>
              ) : (
                <li key={c._id} className="py-2.5 flex items-center gap-3 text-sm">
                  <span className="font-semibold text-stone-800">{c.nameVi}</span>
                  <span className="text-stone-400 text-xs flex-1">{c.nameEn}</span>
                  <button type="button" disabled={busy} onClick={() => { setEditId(c._id); setEditVi(c.nameVi); setEditEn(c.nameEn); setError(""); }} className="p-2 rounded-full text-stone-500 hover:bg-stone-100 disabled:opacity-50 cursor-pointer" aria-label="Sửa danh mục">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" disabled={busy} onClick={() => remove(c)} className="p-2 rounded-full text-red-500 hover:bg-red-50 disabled:opacity-50 cursor-pointer" aria-label="Xóa danh mục">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ),
            )}
          </ul>
          <form onSubmit={add} className="flex flex-wrap items-center gap-2">
            <input className={`${inputCls} flex-1 min-w-[160px]`} value={newVi} onChange={(e) => setNewVi(e.target.value)} placeholder="Tên danh mục (VI) *" aria-label="Tên danh mục (VI)" required />
            <input className={`${inputCls} flex-1 min-w-[160px]`} value={newEn} onChange={(e) => setNewEn(e.target.value)} placeholder="Category name (EN)" aria-label="Category name (EN)" />
            <button type="submit" disabled={busy || !newVi.trim()} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer transition-all">
              Thêm danh mục
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
