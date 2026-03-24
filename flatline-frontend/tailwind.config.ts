import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        'bg-primary': '#101112',
        'line-baseline': '#282828',
        'positive': '#1BE6B3',
        'negative': '#ED6265',
        'text-primary': '#FFFFFF',
        'text-secondary': '#6B7280',
        'text-muted': '#404040',
        'surface': '#1A1A1A',
        'surface-hover': '#242424',
        'border': '#2A2A2A',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
      fontSize: {
        '4xl': '2.25rem',
        '6xl': '3.75rem',
      },
      animation: {
        'pulse-slow': 'pulse 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}

export default config
