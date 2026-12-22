import { DeployFeed } from "@/components/deploy-feed"

export const metadata = { title: "Dashboard" }

export default function Dashboard() {
  return (
    <div className="inner">
      <div className="kicker">Treasury & activity</div>
      <h1>Dashboard</h1>
      <DeployFeed />
    </div>
  )
}
