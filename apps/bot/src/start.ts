import { config as loadEnv } from "dotenv"
import { resolve } from "node:path"
import { z } from "zod"

loadEnv({ path: resolve(process.cwd(), "../../.env") })
loadEnv()

const flag = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1")
const mode = z
  .object({
    DETECTION_ONLY: flag.default("true"),
    DRY_RUN: flag.default("true"),
    KILL_SWITCH: flag.default("false"),
  })
  .parse(process.env)

if (mode.KILL_SWITCH) throw new Error("KILL_SWITCH is on")
if (mode.DETECTION_ONLY && !mode.DRY_RUN) {
  throw new Error("DETECTION_ONLY requires DRY_RUN=true")
}
if (mode.DRY_RUN) {
  process.env.DRY_RUN = "true"
  await import("./detector/observe.js")
} else {
  await import("./main.js")
}
