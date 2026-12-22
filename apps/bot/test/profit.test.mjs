import test from "node:test"
import assert from "node:assert/strict"
import { profitReport, burnAmounts, tokenUnits } from "@echo/db"
import { PUMP_PROGRAM } from "@echo/shared"
import { readTrade } from "../dist/detector/trades.js"

const day = "2026-12-22"
function trade(signature, before, after, net, slot, date = day) {
  return { mint: "coin", launch: "start", signature, slot, chain_time: new Date(date),
    before_tokens: String(before), after_tokens: String(after), net_lamports: String(net) }
}
const first = trade("start", 0, 100, -1000, 1, "2026-12-21")
test("average cost follows partial sales and UTC rollover", () => {
  const sale = trade("a", 100, 75, 200, 2, "2026-12-21")
  const partial = profitReport([first, sale], day)
  assert.equal(partial.daily, null)
  assert.equal(partial.positions.coin.pnl, "-50")
  assert.equal(partial.positions.coin.open, true)
  const result = profitReport([first,sale,trade("c",40,0,550,3),trade("b",75,40,380,3)],day)
  assert.equal(result.daily, "180")
  assert.equal(result.positions.coin.pnl, "130")
  assert.equal(result.positions.coin.open, false)
  assert.equal(result.launches, 1)
  assert.equal(result.positions.coin.today, "180")
  assert.deepEqual(result.positions.coin.receipts.map(x => x.pnl), [30,150])
  assert.deepEqual(result.positions.coin.todaySales, ["b", "c"])
})
test("missing buys, balance gaps and open buys never create fake gains", () => {
  const sale = trade("sale", 60, 0, 550, 4)
  assert.equal(profitReport([sale],day).daily,null)
  assert.equal(profitReport([first,sale],day).unmatched,1)
  assert.equal(profitReport([first],day).positions.coin.pnl,null)
})
test("losses retain fees and do not round to whole SOL", () => {
  const p = profitReport([trade("start",0,151660777334045,-5006979630,1),
    trade("sale",151660777334045,0,4865598207,2)],day)
  assert.equal(p.daily,"-141381423")
})
test("exclude transfers, failed transactions and unrelated programs", () => {
  const balance = (amount) => [{owner:"w",mint:"coin",uiTokenAmount:{amount}}]
  const meta = {preBalances:[100],postBalances:[120],preTokenBalances:balance("50"),
    postTokenBalances:balance("0"),logMessages:["Program "+PUMP_PROGRAM+" invoke [1]",
    "Program log: Instruction: SellV3"],err:null}
  assert.equal(readTrade(meta,"w",0).net,20n)
  assert.equal(readTrade({...meta,err:{}}, "w",0),undefined)
  assert.equal(readTrade({...meta,logMessages:meta.logMessages.slice(1)}, "w",0),undefined)
  assert.equal(readTrade({...meta,logMessages:[]}, "w",0),undefined)
})

test("burn display uses the actual mint decimals and launch supply", () => {
  assert.deepEqual(burnAmounts("1234567890", 6, "1000000000000"), {
    units: "1,234.56789",
    percent: "0.1234%",
  })
  assert.equal(tokenUnits("10000000000000000009", 9), "10,000,000,000.000000009")
  assert.equal(tokenUnits("272", 0), "272")
  assert.equal(tokenUnits("1", 6), "0.000001")
  assert.equal(burnAmounts("1", 6, "1000000000000").percent, "<0.0001%")
  assert.deepEqual(burnAmounts("0", null, null), {units:"0",percent:null})
  assert.equal(tokenUnits("1000", null), null)
  assert.equal(burnAmounts("1100", 0, "1000").percent, null)
})
