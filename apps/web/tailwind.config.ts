import type { Config } from "tailwindcss"

const token = (name: string) => `rgb(var(--echo-${name}) / <alpha-value>)`

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        echo: {
          bg: token("bg"),
          card: token("card"),
          subtle: token("subtle"),
          border: token("border"),
          ink: token("ink"),
          muted: token("muted"),
          accent: token("accent"),
          danger: token("danger"),
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.7s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
      boxShadow: {
        soft: "0 1px 2px rgb(var(--echo-shadow) / 0.04), 0 14px 32px -18px rgb(var(--echo-shadow) / 0.12)",
      },
    },
  },
  plugins: [],
}

export default config
