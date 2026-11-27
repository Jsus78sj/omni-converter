import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Tahoma',
          'Noto Sans Arabic',
          'Noto Kufi Arabic',
          'sans-serif',
        ],
      },
      boxShadow: {
        glow: '0 0 24px -6px rgb(99 102 241 / 0.45)',
      },
    },
  },
  plugins: [],
} satisfies Config;
