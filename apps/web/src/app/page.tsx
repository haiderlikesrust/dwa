import Link from "next/link"
import { countDeploys, latestTreasurySnapshot, burnReport } from "@echo/db"
import { getServerDb, mainMint } from "@/lib/db"
import { lamportsToSol, compactSupply } from "@/lib/utils"
import { Icon, Stats } from "@/components/icon"
import { LaunchGuide } from "@/components/launch-guide"

export const dynamic = "force-dynamic"

export default async function Home() {
  const pool = getServerDb()
  const stats = pool
    ? await Promise.all([
        countDeploys(pool),
        latestTreasurySnapshot(pool),
        burnReport(pool, mainMint(), 0),
      ]).catch(() => null)
    : null
  return (
    <>
      <section className="hero">
        <div className="intro">
          <h1>
            DWAM.
            <br />
            <em>The BWAM killer.</em>
          </h1>
          <p>
            We put BWAM launches to work for DWAM. Profits from mirrored
            launches can fund $DWAM buybacks and burns.
          </p>
          <div className="actions">
            <Link className="button" href="/dashboard">
              Open dashboard <Icon name="arrow" />
            </Link>
            <Link className="button outline" href="/burns">
              Burn tracker <Icon name="arrow" />
            </Link>
          </div>
        </div>
        <svg
          className="waves"
          viewBox="0 0 560 320"
          fill="none"
          aria-hidden="true"
        >
          {Array.from({ length: 42 }, (_, i) => (
            <path
              key={i}
              stroke="currentColor"
              strokeWidth="1.1"
              d={`M0 ${180 + i * 2} C100 ${175 - i * 5}, 140 ${350 - i * 4}, 245 ${174 + i * 2} S370 ${-55 + i * 8}, 450 ${128 + i * 3} Q500 ${240 + i * 1.4}, 560 ${85 + i * 4}`}
            />
          ))}
        </svg>
      </section>
      {stats ? (
        <Stats
          items={[
            ["layers", "Deploys tracked", stats[0].toLocaleString("en-US")],
            [
              "wallet",
              "Dev buy budget",
              stats[1]
                ? lamportsToSol(stats[1].available_for_dev_buy_lamports)
                : "—",
              "SOL",
            ],
            ["flame", "Buyback spend", lamportsToSol(stats[2].spent), "SOL"],
            ["supply", "Supply burned", compactSupply(stats[2].units),
              stats[2].percent ? "$DWAM · " + stats[2].percent : "$DWAM"],
          ]}
        />
      ) : null}
      <LaunchGuide />
    </>
  )
}
