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
  /** Called after every successful add / rename / markup / delete / retranslate so the parent can refetch. */
  onChanged(): void;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export default function CategoryManagerModal({ open, categories, onClose, onChanged }: Props) {
  const notify = useNotify();
  const [newVi, setNewVi] = useState("");
  const [newMarkup, setNewMarkup] = useState("20");
  const [newSpecType, setNewSpecType] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editVi, setEditVi] = useState("");
  const [editSpecType, setEditSpecType] = useState("");
  const [editMarkup, setEditMarkup] = useState("0");
  const [markupDrafts, setMarkupDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const busyRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    setNewVi("");
    setNewMarkup("20");
    setNewSpecType("");
    setEditId(null);
    setFieldError("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const next: Record<string, string> = {};
    for (const c of categories) {
      next[c._id] = c.markup !== undefined ? String(c.markup) : "";
    }
    setMarkupDrafts(next);
  }, [open, categories]);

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
    setFieldError("");
    try {
      await action();
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length > 0) {
        const firstMsg = err.fields.nameVi || err.fields.markup || err.fields.specType || Object.values(err.fields)[0];
        setFieldError(firstMsg);
      } else {
        notify.error(err);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const parseMarkup = (raw: string): number | null => {
    const s = raw.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    const n = Number(s);
    return n >= 0 && n <= 1000 ? n : null;
  };

  const confirmMarkupChange = (c: DeviceCategory, nextMarkup: number): boolean => {
    const count = c.deviceCount ?? 0;
    if (c.markup === undefined) {
      return confirm(
        `Đặt khoản cộng của danh mục "${c.nameVi}" thành ${nextMarkup}%? Thao tác này sẽ thay đổi giá bán của tất cả ${count} thiết bị trong danh mục.`,
      );
    }
    if (c.markup === nextMarkup) return true;
    return confirm(
      `Đổi khoản cộng của danh mục "${c.nameVi}" từ ${c.markup}% thành ${nextMarkup}%? Thao tác này sẽ thay đổi giá bán của tất cả ${count} thiết bị trong danh mục.`,
    );
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    const markup = parseMarkup(newMarkup);
    if (markup === null) {
      setFieldError("Khoản cộng phải từ 0 đến 1000 (%), tối đa 2 chữ số thập phân.");
      return;
    }
    run(async () => {
      const res = await apiRequest<DeviceCategory>("/device-categories", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ nameVi: newVi.trim(), specType: newSpecType, markup }),
      });
      setNewVi("");
      setNewMarkup("20");
      setNewSpecType("");
      afterSave(res, "Đã thêm danh mục.");
    });
  };

  const saveEdit = (c: DeviceCategory) => {
    const raw = editMarkup.trim();
    const payload: { nameVi: string; specType: string; markup?: number } = {
      nameVi: editVi.trim(),
      specType: editSpecType,
    };
    if (c.markup !== undefined || raw !== "") {
      const markup = parseMarkup(raw);
      if (markup === null) {
        setFieldError("Khoản cộng phải từ 0 đến 1000 (%), tối đa 2 chữ số thập phân.");
        return;
      }
      if (!confirmMarkupChange(c, markup)) return;
      payload.markup = markup;
    }
    run(async () => {
      const res = await apiRequest<DeviceCategory>("/device-categories/" + c._id, {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify(payload),
      });
      setEditId(null);
      afterSave(res, "Đã cập nhật danh mục.");
    });
  };

  const saveMarkupRow = (c: DeviceCategory) => {
    const markup = parseMarkup(markupDrafts[c._id] ?? "");
    if (markup === null) {
      setFieldError("Khoản cộng phải từ 0 đến 1000 (%), tối đa 2 chữ số thập phân.");
      return;
    }
    if (!confirmMarkupChange(c, markup)) return;
    run(async () => {
      const res = await apiRequest<DeviceCategory>("/device-categories/" + c._id, {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({ nameVi: c.nameVi, specType: c.specType ?? "", markup }),
      });
      afterSave(res, "Đã cập nhật khoản cộng.");
    });
  };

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
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Quản lý danh mục" className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl my-8">
        <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-800">Quản lý danh mục</h3>
          <button type="button" onClick={close} disabled={busy} className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-8 space-y-5 max-h-[82vh] overflow-y-auto">
          <p className="text-[12px] text-stone-500">
            Chỉ cần nhập tên tiếng Việt — hệ thống tự dịch sang tiếng Anh. Khoản cộng (%) được cộng vào giá nhập, rồi làm tròn lên hàng chục ngàn để ra giá bán toàn danh mục.
          </p>
          {categories.length === 0 && <p className="text-xs text-stone-400">Chưa có danh mục nào. Hãy tạo danh mục trước khi thêm thiết bị.</p>}
          <ul className="divide-y divide-stone-100">
            {categories.map((c) => {
              const baseMarkup = c.markup !== undefined ? String(c.markup) : "";
              const draftVal = markupDrafts[c._id] ?? baseMarkup;
              const markupDirty = draftVal.trim() !== baseMarkup;
              return editId === c._id ? (
                <li key={c._id} className="py-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      className={inputCls + " flex-1 min-w-[160px]"}
                      value={editVi}
                      onChange={(e) => {
                        setEditVi(e.target.value);
                        setFieldError("");
                      }}
                      placeholder="Tên danh mục"
                      aria-label="Tên danh mục"
                    />
                    <div className="flex items-center gap-1.5">
                      <label htmlFor={"cat-edit-markup-" + c._id} className="text-[11px] font-bold text-stone-500 whitespace-nowrap">
                        Khoản cộng (%):
                      </label>
                      <input
                        id={"cat-edit-markup-" + c._id}
                        type="number"
                        min={0}
                        step={0.01}
                        placeholder={c.markup === undefined ? "Giữ nguyên" : undefined}
                        className={inputCls + " w-36"}
                        value={editMarkup}
                        onChange={(e) => {
                          setEditMarkup(e.target.value);
                          setFieldError("");
                        }}
                      />
                    </div>
                    <button type="button" disabled={busy || !editVi.trim()} onClick={() => saveEdit(c)} className="p-2 rounded-full text-green-700 hover:bg-green-50 disabled:opacity-50 cursor-pointer" aria-label="Lưu">
                      <Check className="w-4 h-4" />
                    </button>
                    <button type="button" disabled={busy} onClick={() => { setEditId(null); setFieldError(""); }} className="p-2 rounded-full text-stone-400 hover:bg-stone-100 cursor-pointer" aria-label="Hủy">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-stone-600">
                    Loại thông số
                    <select
                      aria-label="Loại thông số của danh mục"
                      value={editSpecType}
                      onChange={(e) => setEditSpecType(e.target.value)}
                      className={inputCls + " py-1.5 w-auto"}
                    >
                      <option value="">Không có</option>
                      <option value="inverter">Biến tần (công suất, pha, loại)</option>
                      <option value="battery">Pin lưu trữ (dung lượng, điện áp, loại pin)</option>
                    </select>
                  </label>
                </li>
              ) : (
                <li key={c._id} className="py-3 flex flex-wrap items-center gap-3 text-sm">
                  <div className="flex-1 min-w-[180px]">
                    <div className="font-semibold text-stone-800 flex flex-wrap items-center gap-1.5">
                      <span className="truncate">{c.nameVi}</span>
                      <span className="text-stone-400 font-normal text-xs">({c.deviceCount ?? 0} thiết bị)</span>
                      {(c.specType === "inverter" || c.specType === "battery") && (
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-green-100 text-green-800 px-2 py-0.5 rounded-full">
                          {c.specType === "inverter" ? "Biến tần" : "Pin lưu trữ"}
                        </span>
                      )}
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
                  <div className="flex items-center gap-1.5">
                    <label htmlFor={"cat-markup-" + c._id} className="text-[11px] font-semibold text-stone-500 whitespace-nowrap">
                      Khoản cộng (%)
                    </label>
                    <input
                      id={"cat-markup-" + c._id}
                      type="number"
                      min={0}
                      step={0.01}
                      disabled={busy}
                      placeholder={c.markup === undefined ? "—" : undefined}
                      value={draftVal}
                      onChange={(e) => {
                        setMarkupDrafts((prev) => ({ ...prev, [c._id]: e.target.value }));
                        setFieldError("");
                      }}
                      aria-label={`Khoản cộng cho ${c.nameVi}`}
                      className={inputCls + " w-32 py-1.5 px-3 text-right"}
                    />
                    {markupDirty && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => saveMarkupRow(c)}
                        className="px-2.5 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                      >
                        Lưu
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditId(c._id);
                        setEditVi(c.nameVi);
                        setEditSpecType(c.specType ?? "");
                        setEditMarkup(c.markup !== undefined ? String(c.markup) : "");
                        setFieldError("");
                      }}
                      className="p-2 rounded-full text-stone-500 hover:bg-stone-100 disabled:opacity-50 cursor-pointer"
                      aria-label="Sửa danh mục"
                      title="Sửa danh mục"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" disabled={busy} onClick={() => remove(c)} className="p-2 rounded-full text-red-500 hover:bg-red-50 disabled:opacity-50 cursor-pointer" aria-label="Chuyển danh mục vào thùng rác" title="Chuyển vào thùng rác">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {fieldError && (
            <p role="alert" className="text-[11px] font-semibold text-red-600 pl-1">
              {fieldError}
            </p>
          )}
          <form onSubmit={add} className="space-y-2.5 pt-2 border-t border-stone-100">
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={inputCls + " flex-1 min-w-[180px]"}
                value={newVi}
                onChange={(e) => {
                  setNewVi(e.target.value);
                  setFieldError("");
                }}
                placeholder="Tên danh mục *"
                aria-label="Tên danh mục mới"
                required
              />
              <input
                type="number"
                min={0}
                step={0.01}
                className={inputCls + " w-36"}
                value={newMarkup}
                onChange={(e) => {
                  setNewMarkup(e.target.value);
                  setFieldError("");
                }}
                placeholder="Khoản cộng (%)"
                aria-label="Khoản cộng danh mục mới"
              />
              <button type="submit" disabled={busy || !newVi.trim()} className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl cursor-pointer transition-all">
                Thêm danh mục
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-stone-600">
                    Loại thông số
                    <select
                      aria-label="Loại thông số của danh mục mới"
                      value={newSpecType}
                      onChange={(e) => setNewSpecType(e.target.value)}
                      className={inputCls + " py-1.5 w-auto"}
                    >
                      <option value="">Không có</option>
                      <option value="inverter">Biến tần (công suất, pha, loại)</option>
                      <option value="battery">Pin lưu trữ (dung lượng, điện áp, loại pin)</option>
                    </select>
                  </label>
          </form>
        </div>
      </div>
    </div>
  );
}
