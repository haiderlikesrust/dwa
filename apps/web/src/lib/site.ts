import { BookOpen, ChartNoAxesCombined, Flame, LayoutGrid } from "lucide-react"

export const NAV_LINKS = [
  { href: "/", label: "Overview", icon: LayoutGrid },
  { href: "/dashboard", label: "Dashboard", icon: ChartNoAxesCombined },
  { href: "/burns", label: "Burns", icon: Flame },
  { href: "/#how", label: "Guide", icon: BookOpen },
] as const
