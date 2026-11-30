// Sale price = cost + percent, rounded UP to the next 10,000 VND.
// BigInt on basis points: cost * bp can pass 2^53, and float math could round up an extra 10,000.
// The SQL twin is salePriceSql in lib/server/devices/store.ts; keep them identical.
export function salePrice(cost: number, percent: number): number {
  const bp = Math.round(percent * 100);
  const n = BigInt(cost) * BigInt(10000 + bp);
  const d = 100_000_000n;
  return Number(((n + d - 1n) / d) * 10000n);
}
