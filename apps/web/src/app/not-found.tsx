import Link from "next/link"

export default function NotFound() {
  return (
    <div className="inner">
      <div className="kicker">404</div>
      <h1>
        Page not found<span>.</span>
      </h1>
      <Link className="button" href="/">
        Back to home
      </Link>
    </div>
  )
}
