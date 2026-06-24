/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        meridian: {
          teal: '#1D9E75',
          'teal-light': '#E1F5EE',
        },
      },
    },
  },
  plugins: [],
}
