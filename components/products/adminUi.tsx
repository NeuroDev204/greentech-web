import { AlertTriangle } from "lucide-react";

export const inputCls =
  "w-full bg-stone-50 border border-stone-200 focus:border-green-600 focus:bg-white text-stone-800 rounded-xl py-2.5 px-4 text-xs outline-none transition-all placeholder-stone-400";
export const labelCls = "block text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 pl-0.5";

export function ErrorBox({ message }: { message: string }) {
  return (
    <div role="alert" className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl flex items-start gap-3 text-xs">
      <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
      <div>{message}</div>
    </div>
  );
}
