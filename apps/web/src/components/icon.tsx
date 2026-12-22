const paths = {
  arrow: "M4 12h16m-7-7 7 7-7 7",
  external: "M6 18 18 6M6 6h12v12",
  flame:
    "M13 2c1 6-6 6-3 12 2-1 3-3 4-5 6 3 7 13-2 13S2 13 6 8c0 2 1 3 1 3 0-5 4-6 6-9Z",
  supply: "M12 3a9 9 0 1 0 9 9M12 3v9h9M16 3v5h5M16 8l5-5",
  layers: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  wallet:
    "M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m1 4h-5a2 2 0 0 0 0 4h5z",
  pulse: "M2 12h5l3-9 4 18 3-9h5",
  sell: "M3 19V5m0 14h18M7 14l5-5 3 3 6-7m-5 0h5v5",
  target:
    "M12 2v5m0 10v5M2 12h5m10 0h5M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0m7 0h2",
  search: "M16 16l5 5M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0",
}

export type Glyph = keyof typeof paths
export function Icon({ name }: { name: Glyph }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}

export function Stats({
  items,
}: {
  items: [Glyph, string, string, string?][]
}) {
  return (
    <dl className={items.length === 4 ? "stats four" : "stats"}>
      {items.map(([icon, label, value, unit]) => (
        <div key={label}>
          <dt>
            <Icon name={icon} />
            {label}
          </dt>
          <dd>
            {value} <small>{unit}</small>
          </dd>
        </div>
      ))}
    </dl>
  )
}
