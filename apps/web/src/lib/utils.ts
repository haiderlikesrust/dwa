import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function lamportsToSol(lamports: string | number | bigint): string {
  const n = typeof lamports === "bigint" ? Number(lamports) : Number(lamports)
  if (!Number.isFinite(n)) return "—"
  return (n / 1_000_000_000).toFixed(4)
}
export function compactSupply(units: string | null) {
  if (!units) return "—"
  const n = Number(units.replaceAll(",", ""))
  if (n > 0 && n < 0.0001) return "<0.0001"
  return n.toLocaleString("en-US", {
    notation: n >= 100000 ? "compact" : "standard",
    maximumFractionDigits: n < 1 ? 4 : 2,
  })
}
