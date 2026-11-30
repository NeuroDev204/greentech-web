"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "./api";
import type { DevicePage } from "./devices";
import { DeviceQuery, apiListPath, normalizeDevicePage } from "./deviceQuery";

/**
 * Loads one page of devices for the URL query. A newer query aborts the previous request, so a slow
 * answer can never overwrite a fresher one; the previous page stays visible while the next loads.
 */
export function useDeviceList(query: DeviceQuery, pageSize: number, lang: "vi" | "en", isAdmin = false) {
  const [data, setData] = useState<DevicePage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const { q, category, brand, type, phase, power, capacity, sort, page } = query;

  useEffect(() => {
    const controller = new AbortController();
    const current: DeviceQuery = { q, category, brand, type, phase, power, capacity, sort, page };
    setLoading(true);
    apiRequest<unknown>(apiListPath(current, pageSize, lang, isAdmin), { signal: controller.signal })
      .then((res) => {
        setData(normalizeDevicePage(res.data, current, pageSize));
        setError(null);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [q, category, brand, type, phase, power, capacity, sort, page, pageSize, lang, isAdmin, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, loading, error, reload };
}
