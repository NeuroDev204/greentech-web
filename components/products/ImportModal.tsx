"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { ImportReport, formatVnd } from "@/lib/devices";
import { ApiError, apiRequest } from "@/lib/api";
import { useFocusTrap } from "@/components/products/useFocusTrap";
import { useNotify } from "@/components/ui/NotifyProvider";
import { ErrorBox } from "@/components/products/adminUi";

const MAX_IMPORT_BYTES = 4 << 20;

interface Props {
  open: boolean;
  onClose(): void;
  /** Called after commit succeeds so the parent refreshes devices, facets, brands, and categories. */
  onImported(): void;
}

export default function ImportModal({ open, onClose, onImported }: Props) {
  const notify = useNotify();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [fileError, setFileError] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const busyRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  const busy = previewing || committing;
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setReport(null);
    setFileError("");
    setPreviewing(false);
    setCommitting(false);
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

  const runPreview = async (picked: File) => {
    setFile(picked);
    setReport(null);
    setFileError("");
    if (picked.size > MAX_IMPORT_BYTES) {
      setFile(null);
      setFileError("Tệp vượt quá dung lượng tối đa 4 MB.");
      return;
    }
    setPreviewing(true);
    try {
      const fd = new FormData();
      fd.append("file", picked);
      const res = await apiRequest<ImportReport>("/imports/inverters/preview", {
        method: "POST",
        body: fd,
        timeoutMs: 60000,
      });
      setReport(res.data);
    } catch (err) {
      if (err instanceof ApiError && err.code === "VALIDATION_FAILED" && err.fields.file) {
        setFileError(err.fields.file);
      } else {
        notify.error(err);
      }
    } finally {
      setPreviewing(false);
    }
  };

  const commitImport = async () => {
    if (!file || !report || report.errors.length > 0 || busyRef.current) return;
    setCommitting(true);
    setFileError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiRequest<ImportReport>("/imports/inverters/commit", {
        method: "POST",
        body: fd,
        timeoutMs: 120000,
      });
      const r = res.data;
      notify.success(
        `Đã nhập Excel: ${r.created} thêm mới, ${r.updated} cập nhật, ${r.unchanged} không đổi.`,
      );
      onImported();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.details?.report) {
        setReport(err.details.report as ImportReport);
      }
      notify.error(err);
    } finally {
      setCommitting(false);
    }
  };

  if (!open) return null;

  const canConfirm = Boolean(file && report && report.errors.length === 0 && !busy);

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Nhập biến tần từ Excel"
        className="bg-white border border-stone-200 rounded-[2rem] w-full max-w-4xl overflow-hidden shadow-2xl my-8"
      >
        <div className="bg-stone-50 px-8 py-5 border-b border-stone-200/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-green-700" />
            <h3 className="text-lg font-bold text-stone-800">Nhập biến tần từ Excel</h3>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="text-stone-400 hover:text-stone-600 p-1.5 rounded-full hover:bg-stone-200/50 transition-all cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-8 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-4 text-[12px] text-stone-600 space-y-1.5">
            <p>
              <span className="font-bold text-stone-800">Cột bắt buộc (sheet đầu tiên, dòng 1):</span>{" "}
              STT, Hãng, Tên sản phẩm, Công suất (kW), Pha, Loại inverter, Giá nhập (VNĐ); thêm cột "Mã" nếu muốn (tuỳ chọn). Tệp .xlsx tối đa 4 MB.
            </p>
            <p className="text-amber-800 font-medium">
              Lưu ý: sản phẩm được nhận diện theo <span className="font-bold">Hãng + Tên sản phẩm trong tệp</span>. Tên hiển thị trên web tự ghép thành
              "Biến tần + Loại + Hãng + Công suất + Mã". Có cột "Mã" thì mã trong tệp được dùng; không có thì giữ mã đang có (sản phẩm mới tự tách mã từ tên).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 bg-stone-50 border border-dashed border-stone-300 hover:border-green-600 rounded-xl px-4 py-3 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-green-700" />
              {file ? file.name : "Chọn tệp Excel (.xlsx)"}
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={busy}
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (picked) void runPreview(picked);
                }}
              />
            </label>
            {previewing && <span className="text-xs font-semibold text-stone-500">Đang kiểm tra tệp...</span>}
          </div>

          {fileError && <ErrorBox message={fileError} />}

          {report && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
                <SummaryCard label="Tổng dòng" value={report.totalRows} tone="stone" />
                <SummaryCard label="Thêm mới" value={report.created} tone="green" />
                <SummaryCard label="Cập nhật" value={report.updated} tone="blue" />
                <SummaryCard label="Không đổi" value={report.unchanged} tone="stone" />
                <SummaryCard label="Vắng trong tệp" value={report.missing} tone="amber" />
                <SummaryCard label="Trong thùng rác" value={report.inTrash} tone="amber" />
                <SummaryCard label="Lỗi" value={report.errors.length} tone={report.errors.length > 0 ? "red" : "green"} />
              </div>

              {report.errors.length === 0 ? (
                <div className="p-3.5 rounded-2xl bg-green-50 border border-green-200 text-green-800 text-xs flex items-center gap-2.5 font-semibold">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-green-600" />
                  Tệp hợp lệ, không có lỗi. Bấm &quot;Xác nhận nhập&quot; để lưu vào hệ thống.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2.5 font-semibold">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-600" />
                    Phát hiện {report.errors.length} lỗi dữ liệu. Sửa tệp Excel rồi chọn lại để tiếp tục.
                  </div>
                  <div className="border border-red-200 rounded-2xl overflow-hidden">
                    <div className="max-h-60 overflow-y-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead className="bg-red-50 text-red-800 font-bold sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3 text-left w-24">Dòng Excel</th>
                            <th className="py-2.5 px-3 text-left w-40">Cột</th>
                            <th className="py-2.5 px-3 text-left">Lỗi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-red-100">
                          {report.errors.map((err, idx) => (
                            <tr key={`${err.line}-${err.column}-${idx}`} className="bg-white">
                              <td className="py-2 px-3 font-bold text-stone-700">{err.line}</td>
                              <td className="py-2 px-3 font-semibold text-stone-700">{err.column}</td>
                              <td className="py-2 px-3 text-red-700">{err.message}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {report.priceChanges.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600">
                    Thay đổi giá ({report.priceChanges.length})
                  </h4>
                  <div className="border border-stone-200 rounded-2xl overflow-hidden">
                    <div className="max-h-60 overflow-y-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead className="bg-stone-50 text-stone-600 font-bold sticky top-0">
                          <tr>
                            <th className="py-2.5 px-3 text-left w-16">Dòng</th>
                            <th className="py-2.5 px-3 text-left">Hãng</th>
                            <th className="py-2.5 px-3 text-left">Tên sản phẩm</th>
                            <th className="py-2.5 px-3 text-right">Giá nhập cũ</th>
                            <th className="py-2.5 px-3 text-right">Giá nhập mới</th>
                            <th className="py-2.5 px-3 text-right">Giá bán cũ</th>
                            <th className="py-2.5 px-3 text-right">Giá bán mới</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {report.priceChanges.map((pc, idx) => (
                            <tr key={`${pc.line}-${pc.name}-${idx}`} className="bg-white">
                              <td className="py-2 px-3 text-stone-500 font-semibold">{pc.line}</td>
                              <td className="py-2 px-3 text-stone-700 font-semibold">{pc.brand}</td>
                              <td className="py-2 px-3 text-stone-800 font-bold">{pc.name}</td>
                              <td className="py-2 px-3 text-right text-stone-500 whitespace-nowrap">
                                {pc.oldCostPrice !== null ? formatVnd(pc.oldCostPrice) : "—"}
                              </td>
                              <td className="py-2 px-3 text-right font-semibold text-stone-800 whitespace-nowrap">
                                {formatVnd(pc.newCostPrice)}
                              </td>
                              <td className="py-2 px-3 text-right text-stone-500 whitespace-nowrap">
                                {pc.oldSalePrice !== null ? formatVnd(pc.oldSalePrice) : "—"}
                              </td>
                              <td className="py-2 px-3 text-right font-bold text-green-700 whitespace-nowrap">
                                {formatVnd(pc.newSalePrice)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-stone-100">
            <button
              type="button"
              onClick={close}
              disabled={busy}
              className="text-xs font-bold text-stone-500 hover:bg-stone-100 px-5 py-2.5 rounded-xl cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => void commitImport()}
              disabled={!canConfirm}
              className="bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold px-6 py-2.5 rounded-xl cursor-pointer transition-all"
            >
              {committing ? "Đang nhập..." : "Xác nhận nhập"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "stone" | "green" | "blue" | "amber" | "red";
}) {
  const toneCls = {
    stone: "bg-stone-50 border-stone-200 text-stone-800",
    green: "bg-green-50 border-green-200 text-green-800",
    blue: "bg-blue-50 border-blue-200 text-blue-800",
    amber: "bg-amber-50 border-amber-200 text-amber-800",
    red: "bg-red-50 border-red-200 text-red-700",
  }[tone];

  return (
    <div className={`rounded-2xl border px-3 py-2.5 ${toneCls}`}>
      <div className="text-[11px] font-semibold opacity-80">{label}</div>
      <div className="text-lg font-black mt-0.5">{value}</div>
    </div>
  );
}
