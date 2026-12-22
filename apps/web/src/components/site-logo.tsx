import Link from "next/link"

export function SiteLogo() {
  return (
    <Link href="/#top" className="brand" aria-label="DWAM home">
      <strong>
        <span>[</span>dwam<span>]</span>
      </strong>
    </Link>
  )
}
