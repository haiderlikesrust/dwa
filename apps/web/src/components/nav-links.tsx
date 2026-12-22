"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, Check, ChevronDown, Copy, Wallet } from "lucide-react"
import { NAV_LINKS } from "@/lib/site"

export function NavLinks({
  wallet,
  coinUrl,
}: {
  wallet: string
  coinUrl?: string
}) {
  const path = usePathname()
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [copy, setCopy] = useState("Copy address")
  const [onGuide, setGuide] = useState(false)
  useEffect(() => {
    function update() {
      const guide = document.getElementById("how")
      setGuide(
        !!guide &&
          (guide.getBoundingClientRect().top <=
            (document.querySelector("header")?.offsetHeight ?? 0) + 38 ||
            (window.scrollY > 0 &&
              window.scrollY + window.innerHeight >=
                document.body.scrollHeight - 2)),
      )
    }
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false)
    }
    update()
    setOpen(false)
    document.addEventListener("pointerdown", outside)
    document.addEventListener("focusin", outside)
    document.addEventListener("keydown", key)
    window.addEventListener("scroll", update)
    window.addEventListener("resize", update)
    return () => {
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("focusin", outside)
      document.removeEventListener("keydown", key)
      window.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [path])
  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(wallet)
      setCopy("Copied")
    } catch {
      setCopy("Select the address above")
    }
  }
  return (
    <div className="navigation" ref={root}>
      <nav aria-label="Main">
        {NAV_LINKS.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href === "/" ? "/#top" : href}
            onClick={() => setOpen(false)}
            aria-current={
              (onGuide ? "/#how" : path === "/profit" ? "/dashboard" : path) === href ? "page" : undefined
            }
          >
            <Icon aria-hidden="true" size={17} strokeWidth={1.85} />
            {label}
          </Link>
        ))}
      </nav>
      <button
        className="wallet"
        aria-expanded={open}
        onClick={() => {
          setCopy("Copy address")
          setOpen(!open)
        }}
      >
        <Wallet size={17} /> BWAM wallet <ChevronDown size={15} />
      </button>
      {open && (
        <div className="dropdown">
          <strong>Tracked wallet</strong>
          <code>{wallet}</code>
          <button onClick={copyAddress} aria-live="polite">
            {copy}{" "}
            {copy === "Copied" ? <Check size={16} /> : <Copy size={16} />}
          </button>
          <a
            href={"https://solscan.io/account/" + wallet}
            target="_blank"
            rel="noreferrer"
          >
            View on Solscan <ArrowUpRight size={16} />
          </a>
          {coinUrl && (
            <a href={coinUrl} target="_blank" rel="noreferrer">
              View $DWAM <ArrowUpRight size={16} />
            </a>
          )}
        </div>
      )}
    </div>
  )
}
