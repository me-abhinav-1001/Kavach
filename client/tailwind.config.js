/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        calm: { bg: '#FFFDF9', panel: '#F8FAFC' },
        crimson: { DEFAULT: '#B91C1C', dark: '#7F1D1D', soft: '#FEF2F2' },
        amberx: { DEFAULT: '#B45309', soft: '#FFFBEB' },
        emeraldx: { DEFAULT: '#047857', soft: '#ECFDF5' },
        ink: { DEFAULT: '#0F172A', soft: '#334155', muted: '#475569' },
      },
      fontFamily: {
        sans: [
          'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Noto Sans', 'Noto Sans Devanagari',
          'Mangal', 'Nirmala UI', 'sans-serif',
        ],
      },
      fontSize: {
        base: ['18px', '1.6'],
        lg: ['20px', '1.55'],
        xl: ['22px', '1.5'],
        '2xl': ['26px', '1.35'],
        '3xl': ['30px', '1.25'],
      },
      keyframes: {
        'ring-pulse': {
          '0%': { transform: 'scale(1)', opacity: '0.55' },
          '100%': { transform: 'scale(1.6)', opacity: '0' },
        },
        wave: {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
      },
      animation: {
        'ring-pulse': 'ring-pulse 1.4s ease-out infinite',
        wave: 'wave 0.9s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
