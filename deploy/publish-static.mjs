import { randomUUID } from "node:crypto"
import {
  copyFile,
  mkdir,
  readdir,
  rename,
  stat,
  utimes,
  unlink,
} from "node:fs/promises"
import { dirname, join } from "node:path"

const current = "static-build"
const shared = "apps/web/.next/static"
const now = new Date()
const cutoff = now.getTime() - 30 * 86400000

// Next generates content-addressed assets. Publish complete files atomically.
async function visit(dir, handle, prefix = "") {
  for (const item of await readdir(join(dir, prefix), {
    withFileTypes: true,
  })) {
    const path = join(prefix, item.name)
    if (item.isDirectory()) await visit(dir, handle, path)
    if (item.isFile()) await handle(path)
  }
}
await mkdir(shared, { recursive: true })
await visit(current, async (path) => {
  const file = join(shared, path)
  await mkdir(dirname(file), { recursive: true })
  const temp = file + "." + randomUUID() + ".tmp"
  await copyFile(join(current, path), temp)
  await utimes(temp, now, now)
  await rename(temp, file)
})
await visit(shared, async (path) => {
  const file = join(shared, path)
  try {
    if ((await stat(file)).mtimeMs < cutoff) await unlink(file)
  } catch (error) {
    if (error.code !== "ENOENT") throw error
  }
})
