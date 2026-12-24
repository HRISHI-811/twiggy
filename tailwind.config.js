/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/client/index.html', './src/client/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#FFF4ED',
          100: '#FFE6D4',
          200: '#FFCBA8',
          300: '#FFA570',
          400: '#FF7636',
          500: '#F25C05',
          600: '#D94E00',
          700: '#B43E04',
        },
        canvas: '#FAF8F5',
        ink: '#1C1917',
        stonewarm: '#6B6258',
        borderwarm: '#EAE3D9',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        soft: '0 2px 12px -2px rgba(28, 25, 23, 0.06), 0 1px 3px rgba(28, 25, 23, 0.04)',
        lift: '0 10px 30px -8px rgba(28, 25, 23, 0.12), 0 2px 6px rgba(28, 25, 23, 0.05)',
      },
    },
  },
  plugins: [],
};
