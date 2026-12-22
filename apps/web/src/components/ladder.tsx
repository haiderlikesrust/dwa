"use client"

import { useState } from "react"
import { Minus, Plus } from "lucide-react"

const guide = [
  [
    "Watch for launches",
    "DWAM monitors the BWAM wallet for new tokens created on pump.fun.",
  ],
  [
    "Mirror the token",
    "Each mirror gets a separate mint with the original metadata. The initial buy is limited by the available treasury budget.",
  ],
  [
    "Sell in stages",
    "The default strategy sells 25% of the original position at 1.5×, another 25% at 2× and the remaining 50% at 3×.",
  ],
  [
    "Buy back and burn",
    "When a main token is configured, the bot uses eligible proceeds to buy it and burn the purchased tokens.",
  ],
]
const stages = [
  [1.5, 25],
  [2, 50],
  [3, 100],
] as const
const x = (multiple: number) => 46 + (multiple - 1) * 164
const y = (percent: number) => 166 - percent * 1.42
const curve = "M46 166 H128 V130.5 H210 V95 H374 V24 H456"

export function Ladder() {
  const [multiple, setMultiple] = useState(2)
  const [expanded, setExpanded] = useState<number | null>(2)
  const sold = stages.reduce<number>(
    (value, [threshold, share]) => (multiple >= threshold ? share : value),
    0,
  )
  return (
    <section id="how">
      <div>
        <h2>How it works</h2>
        {guide.map(([title, body], i) => (
          <div className="entry" key={title}>
            <h3>
              <button
                aria-expanded={expanded === i}
                aria-controls={"guide-" + i}
                onClick={() => setExpanded(expanded === i ? null : i)}
              >
                <span>0{i + 1}</span>
                {title}
                {expanded === i ? <Minus size={18} /> : <Plus size={18} />}
              </button>
            </h3>
            <p id={"guide-" + i} hidden={expanded !== i}>
              {body}
            </p>
          </div>
        ))}
      </div>
      <figure>
        <figcaption>
          Share of position sold <small>Default example</small>
        </figcaption>
        <svg
          viewBox="0 0 474 202"
          role="img"
          aria-label="Cumulative share sold as the price rises"
        >
          <defs>
            <clipPath id="progress">
              <rect width={x(multiple) + 0.1} height="176" />
            </clipPath>
          </defs>
          {[0, 25, 50, 75, 100].map((n) => (
            <g key={n}>
              <text x="34" textAnchor="end" y={y(n) + 4}>
                {n}%
              </text>
              <path
                d={"M46 " + y(n) + "H456"}
                stroke="#dde2ea"
                strokeDasharray="3 4"
              />
            </g>
          ))}
          {[1, 1.5, 2, 2.5, 3, 3.5].map((n) => (
            <text key={n} x={x(n)} y="191" textAnchor="middle">
              {n}×
            </text>
          ))}
          <path d={curve} fill="none" stroke="#c6d0df" strokeWidth="3" />
          <g clipPath="url(#progress)">
            <path d={curve + " V166 Z"} fill="#e7eeff" />
            <path d={curve} fill="none" stroke="currentColor" strokeWidth="3" />
          </g>
          <circle
            cx={x(multiple)}
            cy={y(sold)}
            r="6"
            fill="currentColor"
            stroke="white"
            strokeWidth="2"
          />
        </svg>
        <label htmlFor="multiple">
          Price multiple <strong>{multiple.toFixed(1)}×</strong>
        </label>
        <input
          id="multiple"
          type="range"
          min="1"
          max="3.5"
          step="0.1"
          value={multiple}
          onChange={(e) => setMultiple(Number(e.target.value))}
        />
        <output htmlFor="multiple">
          <b>{sold}% sold</b> · {100 - sold}% remaining
        </output>
      </figure>
    </section>
  )
}
