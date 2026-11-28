/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Geist', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['Geist Mono', 'monospace']
      },
      colors: {
        ink: {
          DEFAULT: '#0E1A16',
          light: '#1B2C27'
        },
        paper: {
          DEFAULT: '#F6F5F0',
          pure: '#FFFFFF',
          card: '#FCFCF9'
        },
        mint: {
          DEFAULT: '#1F9D6B',
          soft: '#DDF2E8',
          deep: '#0F5C3F',
          hover: '#198057'
        },
        amber: {
          DEFAULT: '#E8A33D',
          soft: '#FBEFD9',
          deep: '#B37318'
        },
        rose: {
          DEFAULT: '#D9534F',
          soft: '#F9E1E0',
          deep: '#B32B27'
        },
        line: '#E4E2DA',
        muted: '#5F6964'
      }
    },
  },
  plugins: [],
}
