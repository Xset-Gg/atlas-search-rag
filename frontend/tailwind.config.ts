import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#080a12",
          900: "#0c1020",
          850: "#111629",
          800: "#171e34",
          700: "#232c48",
        },
        accent: {
          DEFAULT: "#8b5cf6",
          soft: "#b69aff",
          cyan: "#55b8ff",
        },
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(139,92,246,0.25), 0 12px 48px -16px rgba(87,110,255,0.55)",
      },
      backgroundImage: {
        "accent-gradient": "linear-gradient(120deg, #7655f6 0%, #428cf5 100%)",
      },
    },
  },
  plugins: [],
};

export default config;
