import type { Metadata } from "next"
import { DM_Mono, Manrope } from "next/font/google"
import { NavLinks } from "@/components/nav-links"
import { SiteLogo } from "@/components/site-logo"
import "./globals.css"

const sans = Manrope({ subsets: ["latin"], variable: "--font-sans" })
const mono = DM_Mono({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-mono",
})

export const metadata: Metadata = {
  title: { default: "[dwam] | Home", template: "%s | [dwam]" },
  description:
    "Track BWAM mirror launches, treasury activity and DWAM buybacks on Solana.",
}

export const dynamic = "force-dynamic"

export default function Layout({ children }: { children: React.ReactNode }) {
  const mint =
    process.env.MAIN_COIN_MINT || process.env.NEXT_PUBLIC_MAIN_COIN_MINT
  const wallet =
    process.env.BWAM_WALLET || "bwamJzztZsepfkteWRChggmXuiiCQvpLqPietdNfSXa"
  return (
    <html lang="en" className={sans.variable + " " + mono.variable}>
      <body id="top">
        <header>
          <div className="wrap bar">
            <SiteLogo />
            <NavLinks
              wallet={wallet}
              coinUrl={
                mint
                  ? (process.env.PUMP_FUN_URL ||
                      process.env.NEXT_PUBLIC_PUMP_FUN_URL ||
                      "https://pump.fun") +
                    "/coin/" +
                    mint
                  : undefined
              }
            />
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer>
          <div className="wrap bar">
            <SiteLogo />
            <span>Solana · pump.fun</span>
            <a href="#">Back to top ↑</a>
          </div>
        </footer>
      </body>
    </html>
  )
}
