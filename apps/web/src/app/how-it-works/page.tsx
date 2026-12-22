import Link from "next/link"
import { ArrowRight, ArrowUpRight, ChevronDown, Radio, Layers3 } from "lucide-react"
import { LaunchFlow } from "@/components/launch-flow"
import { Contents, BudgetExample } from "./examples"
import "./how.css"

export const metadata = {
  title: "How it works",
  description:
    "Follow a BWAM launch through DWAM’s treasury rules, mirror token, staged sales and verified buyback burns.",
}

const topics: [string, string][] = [
  ["detection", "Launch detection"],
  ["mirrors", "Mirror tokens"],
  ["treasury", "Treasury budget"],
  ["sales", "Staged sales"],
  ["burns", "Buybacks & burns"],
  ["verification", "Reading the data"],
]

export default function HowItWorks() {
  return (
    <div className="how-page">
      <div className="how-intro">
        <div>
          <h1>How it works</h1>
          <p>
            DWAM watches BWAM’s pump.fun launches on Solana. In live mode, DWAM can launch a
            separate token, sell its own position in stages and use profits to buy back and burn
            $DWAM.
          </p>
        </div>
        <LaunchFlow />
      </div>

      <div className="how-layout">
        <Contents topics={topics} />
        <article className="how-steps">
          <section id="detection">
            <h2>How DWAM spots a launch</h2>
            <p>
              DWAM looks for transactions signed by the tracked BWAM wallet that create a token
              on pump.fun. It records the token name, ticker, mint address and a link to the
              original transaction.
            </p>
            <div className="how-modes">
              <div>
                <h3>
                  <Radio size={18} aria-hidden="true" /> Dry run
                </h3>
                <p>
                  DWAM watches public activity and estimates BWAM’s trading results. It spends
                  no SOL, creates no tokens and makes no claims or burns.
                </p>
              </div>
              <div>
                <h3>
                  <Layers3 size={18} aria-hidden="true" /> Live mode
                </h3>
                <p>
                  DWAM checks its treasury before it attempts a mirror. The dashboard shows
                  which attempts succeeded, failed or were skipped.
                </p>
              </div>
            </div>
            <Link href="/dashboard">
              Check the current mode <ArrowRight />
            </Link>
          </section>

          <section id="mirrors">
            <h2>One name, two token addresses</h2>
            <p>
              A <strong>mint</strong> is a token’s unique address on Solana. A mirror uses the
              original name, ticker and metadata link, but DWAM creates a new mint and pays for
              its own initial purchase.
            </p>
            <p>
              The two tokens trade independently. A sale by BWAM has no direct effect on DWAM’s
              balance. Any trading profit available to DWAM comes from its own sales.
            </p>
            <p>
              The <strong>$DWAM</strong> coin is separate from both. It’s the token the bot can
              buy back and burn. Open a deployment on the dashboard to compare the BWAM and DWAM
              mint addresses.
            </p>
            <h3>Which launches qualify?</h3>
            <p>
              DWAM excludes Mayhem launches and legacy cashback tokens. For eligible launches it
              uses the same quote token and holder reward setting. SOL and USDC use Pump’s
              standard fee schedule. A custom pair can set a creator fee, for example 0.3% or
              1%. Open a new launch on the dashboard to see its settings.
            </p>
            <p>
              For USDC and other token pairs, DWAM requests a Jupiter swap within the SOL
              budget. The swap, mint creation and initial purchase must succeed together. If a
              route is unavailable or simulation fails, DWAM skips the purchase. Network fees
              can still apply to a transaction that fails on-chain.
            </p>
            <h3>Who receives the fees?</h3>
            <p>
              Holder reward launches route creator fees through Pump’s holder rewards program.
              For other eligible mirrors, DWAM keeps checking for BWAM’s fee split, even if it
              appears later. It replaces BWAM’s share with the DWAM treasury and keeps the other
              recipients and their percentages. Until the change is confirmed, the mirror’s
              current fee settings apply.
            </p>
          </section>

          <section id="treasury">
            <h2>How much can DWAM spend?</h2>
            <p>
              The initial purchase is called the <strong>dev buy</strong>. With the default
              settings, DWAM sets aside 0.5 SOL, then budgets up to 8 SOL for a single launch.
              It recalculates the budget from the current balance each time. There’s no daily
              spending cap.
            </p>
            <p>
              Choose a sample treasury balance to see how the default rules split it before
              transaction costs.
            </p>
            <BudgetExample />
            <h3>Where creator fees go</h3>
            <p>
              In live mode, an optional fee collector checks every 10 seconds for eligible SOL
              fees. The treasury wallet must be the configured coin’s creator. The bot only
              submits a claim if a simulation shows a net increase in its balance. Collected SOL
              counts toward future budgets.
            </p>
          </section>

          <section id="sales">
            <h2>How staged sales work</h2>
            <p>
              DWAM checks open positions every 15 seconds in live mode. For the next batch of
              tokens, it compares the quoted sale proceeds with what that batch cost. Each stage
              sells a share of the <strong>original position</strong>.
            </p>
            <div className="how-table">
              <table>
                <caption>Default schedule for 1,000 mirror tokens</caption>
                <thead>
                  <tr>
                    <th scope="col">Target</th>
                    <th scope="col">Share sold</th>
                    <th scope="col">Tokens sold</th>
                    <th scope="col">Tokens left</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">1.5×</th>
                    <td>25%</td>
                    <td>250</td>
                    <td>750</td>
                  </tr>
                  <tr>
                    <th scope="row">2×</th>
                    <td>25%</td>
                    <td>250</td>
                    <td>500</td>
                  </tr>
                  <tr>
                    <th scope="row">3×</th>
                    <td>50%</td>
                    <td>500</td>
                    <td>0</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <h3>What counts as profit?</h3>
            <p>
              Suppose DWAM spent 4 SOL on those 1,000 tokens. The first 250 cost 1 SOL. If the
              confirmed sale returns 1.5 SOL after fees, the realized profit on that sale is{" "}
              <strong>0.5 SOL</strong>. The other 750 tokens are still exposed to price changes.
            </p>
            <p>
              These are example targets. A price can change between the quote and the sale, and
              a target may never be reached. A position can lose money.
            </p>
          </section>

          <section id="burns">
            <h2>What gets burned?</h2>
            <p>
              When the main token is configured, DWAM can use positive profit from a confirmed
              sale to buy $DWAM. It can also use treasury surplus above the reserve and the
              maximum dev buy when it detects a new launch.
            </p>
            <p>
              The bot includes the purchase and burn in one transaction. Burning removes the
              purchased tokens from supply. A failed transaction adds nothing to the tracker.
            </p>
            <dl className="terms">
              <div>
                <dt>Buyback spend</dt>
                <dd>
                  The SOL the wallet spent on recorded buyback and burn transactions, including
                  transaction costs.
                </dd>
              </div>
              <div>
                <dt>Supply burned</dt>
                <dd>
                  The number of $DWAM tokens destroyed in those confirmed transactions. Each
                  signature counts once. The percentage uses the original launch supply when
                  available.
                </dd>
              </div>
            </dl>
            <Link href="/burns">
              View the burn tracker <ArrowRight />
            </Link>
          </section>

          <section id="verification">
            <h2>How to read the dashboard</h2>
            <p>
              Choose a UTC date, then open a token row to see its mint, launch transaction and
              recorded sales. Follow the arrow beside a transaction to verify it on Solscan.
            </p>
            <dl className="terms">
              <div>
                <dt>BWAM activity</dt>
                <dd>
                  The tracked wallet’s launches and estimated profit or loss. These figures
                  belong to BWAM.
                </dd>
              </div>
              <div>
                <dt>DWAM deploys</dt>
                <dd>
                  The bot’s own launch attempts. A confirmed deployment has a separate mint and
                  transaction. This list can be empty during dry run.
                </dd>
              </div>
              <div>
                <dt>DWAM profits</dt>
                <dd>
                  Net proceeds from recorded mirror sales minus the portion of the initial buy
                  budget sold. This estimate excludes launch fees, creator claims and buyback
                  spending.
                </dd>
              </div>
            </dl>
            <details>
              <summary>
                How does BWAM’s daily P&amp;L work? <ChevronDown />
              </summary>
              <p>
                Profit and loss (P&amp;L) counts sales on the selected UTC day, even if the
                token launched earlier. DWAM subtracts the average cost of the tokens sold from
                the net SOL and wrapped SOL received. Unsold tokens, unmatched trades and
                separate creator fees are excluded. Other payments in the same transaction can
                affect the estimate.
              </p>
              <p>
                Overview shows each recent launch’s total since it was first tracked. The
                dashboard shows that launch’s result for the selected day. The win rate counts
                profitable launches among those with matched sales that day.
              </p>
            </details>
            <details>
              <summary>
                Why can USD totals change? <ChevronDown />
              </summary>
              <p>
                DWAM converts SOL using the latest available SOL/USD quote. A change in that
                quote can move the displayed dollar value even when the underlying SOL result
                stays the same.
              </p>
            </details>
            <details>
              <summary>
                What does “Partial history” mean? <ChevronDown />
              </summary>
              <p>
                DWAM is still collecting earlier transactions. It leaves out trades that it
                can’t match to a purchase. Totals may change as more records arrive. A dash
                means the figure is unavailable, while zero means the recorded amount is zero.
              </p>
            </details>
            <div className="how-actions">
              <Link className="button" href="/dashboard">
                Open dashboard <ArrowRight />
              </Link>
              <Link href="/profit">
                Daily breakdown <ArrowUpRight />
              </Link>
            </div>
          </section>
        </article>
      </div>
    </div>
  )
}
