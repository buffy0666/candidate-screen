import type { Config } from "tailwindcss";

export default {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        score: {
          great: "#16a34a",
          good: "#22c55e",
          fair: "#eab308",
          poor: "#dc2626",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
