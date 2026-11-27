"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Trash2, X, Check, AlertTriangle, Languages } from "lucide-react";
import { DeviceCategory } from "@/lib/devices";
import { ApiError, ApiResult, apiRequest } from "@/lib/api";
import { useFocusTrap } from "@/components/products/useFocusTrap";
import { useNotify } from "@/components/ui/NotifyProvider";
import { inputCls } from "@/components/products/adminUi";

interface Props {
  open: boolean;
  categories: DeviceCategory[];
  onClose(): void;
  /** Called after every successful add / rename / delete / retranslate so the parent can refetch. */
  onChanged(): void;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export default function CategoryManagerModal({ open, categories, onClose, onChanged }: Props) {
  const notify = useNotify();
  const [newVi, setNewVi] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editVi, setEditVi] = useState("");
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState("");
  const busyRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    setNewVi("");
    setEditId(null);
    setNameError("");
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

  const retranslate = useCallback(
    async (id: string) => {
      try {
        const res = await apiRequest<DeviceCategory>("/device-categories/" + id + "/translate", { method: "POST" });
        const failed = res.warnings.find((w) => w.code === "TRANSLATION_FAILED");
        if (failed) notify.warn(failed.message, { label: "Dịch lại", run: () => void retranslate(id) });
        else notify.success("Đã dịch lại sang tiếng Anh.");
        onChanged();
      } catch (err) {
        notify.error(err, { onRetry: () => void retranslate(id) });
      }
    },
    [notify, onChanged],
  );

  const afterSave = (res: ApiResult<DeviceCategory>, doneText: string) => {
    const failed = res.warnings.find((w) => w.code === "TRANSLATION_FAILED");
    if (failed) notify.warn(failed.message, { label: "Dịch lại", run: () => void retranslate(res.data._id) });
    else notify.success(doneText);
  };

  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNameError("");
    try {
      await action();
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.fields.nameVi) setNameError(err.fields.nameVi);
      else notify.error(err);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await apiRequest<DeviceCategory>("/device-categories", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ nameVi: newVi.trim() }),
      });
      setNewVi("");
      afterSave(res, "Đã thêm danh mục.");
    });
  };

  const save = (id: string) =>
    run(async () => {
      const res = await apiRequest<DeviceCategory>("/device-categories/" + id, {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({ nameVi: editVi.trim() }),
      });
      setEditId(null);
      afterSave(res, "Đã đổi tên danh mục.");
    });

  const remove = (c: DeviceCategory) => {
    if (!confirm("Chuyển danh mục \"" + c.nameVi + "\" vào thùng rác?")) return;
    run(async () => {
      await apiRequest("/device-categories/" + c._id, { method: "DELETE" });
      notify.success("Đã chuyển danh mục vào thùng rác.");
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
          <p className="text-[12px] text-stone-500">Chỉ cần nhập tên tiếng Việt — hệ thống tự dịch sang tiếng Anh.</p>
          {categories.length === 0 && <p className="text-xs text-stone-400">Chưa có danh mục nào. Hãy tạo danh mục trước khi thêm thiết bị.</p>}
          <ul className="divide-y divide-stone-100">
            {categories.map((c) =>
              editId === c._id ? (
                <li key={c._id} className="py-2.5 flex flex-wrap items-center gap-2">
                  <input className={inputCls + " flex-1 min-w-[160px]"} value={editVi} onChange={(e) => { setEditVi(e.target.value); setNameError(""); }} placeholder="Tên danh mục" aria-label="Tên danh mục" aria-invalid={nameError ? true : undefined} />
                  <button type="button" disabled={busy || !editVi.trim()} onClick={() => save(c._id)} className="p-2 rounded-full text-green-700 hover:bg-green-50 disabled:opacity-50 cursor-pointer" aria-label="Lưu">
                    <Check className="w-4 h-4" />
                  </button>
                  <button type="button" disabled={busy} onClick={() => { setEditId(null); setNameError(""); }} className="p-2 rounded-full text-stone-400 hover:bg-stone-100 cursor-pointer" aria-label="Hủy">
                    <X className="w-4 h-4" />
                  </button>
                  {nameError && <p role="alert" className="basis-full text-[11px] font-semibold text-red-600 pl-1">{nameError}</p>}
                </li>
              ) : (
                <li key={c._id} className="py-2.5 flex items-center gap-3 text-sm">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-stone-800 truncate">
                      {c.nameVi} <span className="text-stone-400 font-normal text-xs">({c.deviceCount ?? 0} thiết bị)</span>
                    </div>
                    {c.enStatus === "failed" || !c.nameEn ? (
                      <div className="text-xs text-amber-700 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Chưa dịch được sang tiếng Anh
                        <button type="button" disabled={busy} onClick={() => void retranslate(c._id)} className="inline-flex items-center gap-1 font-bold underline disabled:opacity-50 cursor-pointer">
                          <Languages className="w-3.5 h-3.5" />
                          Dịch lại
                        </button>
                      </div>
                    ) : (
                      <div className="text-xs text-stone-400 truncate">{c.nameEn}</div>
                    )}
                  </div>
                  <button type="button" disabled={busy} onClick={() => { setEditId(c._id); setEditVi(c.nameVi); setNameError(""); }} className="p-2 rounded-full text-stone-500 hover:bg-stone-100 disabled:opacity-50 cursor-pointer" aria-label="Sửa danh mục" title="Đổi tên">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" disabled={busy} onClick={() => remove(c)} className="p-2 rounded-full text-red-500 hover:bg-red-50 disabled:opacity-50 cursor-pointer" aria-label="Chuyển danh mục vào thùng rác" title="Chuyển vào thùng rác">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ),
            )}
          </ul>
          <form onSubmit={add} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <input className={inputCls + " flex-1 min-w-[200px]"} value={newVi} onChange={(e) => { setNewVi(e.target.value); setNameError(""); }} placeholder="Tên danh mục *" aria-label="Tên danh mục mới" aria-invalid={nameError && editId === null ? true : undefined} required />
              <button type="submit" disabled={busy || !newVi.trim()} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer transition-all">
                Thêm danh mục
              </button>
            </div>
            {nameError && editId === null && <p role="alert" className="text-[11px] font-semibold text-red-600 pl-1">{nameError}</p>}
          </form>
        </div>
      </div>
    </div>
  );
}
