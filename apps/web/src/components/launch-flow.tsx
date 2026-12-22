/** A schematic of the live path. The three marks share a single coordinate system. */
export function LaunchFlow() {
  return (
    <figure
      className="launch-flow"
      aria-label="From a BWAM launch to a DWAM mirror and a possible buyback burn"
    >
      <svg
        viewBox="0 0 420 124"
        fill="none"
        aria-hidden="true"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g stroke="#819ff1" strokeWidth="1.6">
          <path strokeDasharray="3 5" d="M111 64H164M256 64H309" />
          <path d="m158 59 6 5-6 5m145-10 6 5-6 5" />
        </g>
        <g transform="translate(70 64)">
          <circle r="46" fill="#eff4ff" stroke="#d8e4ff" />
          <circle r="36" fill="white" stroke="#9cb5f8" />
          <circle r="24" stroke="#c4d4ff" />
          <circle r="12" stroke="#c4d4ff" />
          <path d="M0 0V-36A36 36 0 0 1 29-21Z" fill="#dce7ff" />
          <path d="M0 0 29-21" stroke="currentColor" strokeWidth="2" />
          <circle r="4" fill="currentColor" />
          <circle cx="-18" cy="16" r="3.5" fill="#8ba9ff" />
          <circle cx="22" cy="-16" r="8" fill="#315ce8" fillOpacity=".14" />
          <circle cx="22" cy="-16" r="4" fill="currentColor" />
        </g>
        <g transform="translate(210 41)" strokeWidth="1.7">
          {[36, 18, 0].map((y) => (
            <path
              key={y}
              transform={"translate(0 " + y + ")"}
              d="M-38 3Q-42 0-38-3L-4-21Q0-23 4-21L38-3Q42 0 38 3L4 21Q0 23-4 21Z"
              fill={y === 0 ? "#365fdb" : y === 18 ? "#e4edff" : "white"}
              stroke={y === 0 ? "#305ad3" : "#85a2f6"}
            />
          ))}
          <path d="m-13 0 13-7 13 7-13 7Z" stroke="white" />
        </g>
        <g transform="translate(350 64)">
          <circle r="46" fill="#eff4ff" stroke="#d8e4ff" />
          <circle r="36" fill="#fff" stroke="#9cb5f8" />
          <path
            d="M-16 6C-16-3-8-6-9-13C-4-10-4-6-4-5C3-11-1-18 1-23C15-12 19 0 16 9C13 23-11 26-16 11Z"
            fill="#365fdb"
          />
          <path d="M-6 11C-6 5 1 1 2-4C8 4 11 11 6 16C2 21-6 19-6 11Z" fill="#e4edff" />
          <path d="M19-24V-14M14-19H24M-22-4V2M-25-1H-19" stroke="#7998f4" strokeWidth="1.7" />
        </g>
      </svg>
      <figcaption aria-hidden="true">
        <span>BWAM launch</span>
        <span>DWAM mirror</span>
        <span>$DWAM burn</span>
      </figcaption>
    </figure>
  )
}
