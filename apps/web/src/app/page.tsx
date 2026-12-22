import Link from "next/link"
import { getServerDb, homeStats } from "@/lib/db"
import { Icon } from "@/components/icon"
import { HomeActivity } from "@/components/home-activity"

export const dynamic = "force-dynamic"

export default async function Home() {
  const pool = getServerDb()
  const totals = pool ? await homeStats(pool).catch(() => null) : null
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
      <HomeActivity initialStats={totals?.stats ?? null} />
    </>
  )
}
