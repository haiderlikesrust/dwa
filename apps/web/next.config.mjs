import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js"

/**
 * Two dev servers sharing one build folder overwrite each other's route
 * manifests, which shows up as random 404s. A dev server on a non-default
 * port therefore gets its own folder.
 */
function devDistDir(phase) {
  const port = process.env.PORT
  if (phase !== PHASE_DEVELOPMENT_SERVER || !port || port === "3000") return ".next"
  return `.next-dev-${port}`
}

/** @type {(phase: string) => import('next').NextConfig} */
const nextConfig = (phase) => ({
  distDir: devDistDir(phase),
  transpilePackages: ["@echo/shared", "@echo/db"],
  experimental: {
    serverComponentsExternalPackages: ["pg"],
  },
})

export default nextConfig
