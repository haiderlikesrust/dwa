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