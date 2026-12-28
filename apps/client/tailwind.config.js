/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        slate: {
          800: '#1E293B',
          855: '#0F172A',
          900: '#151D2C',
          950: '#0B0F19',
        },
        stone: {
          800: '#1E293B',
          900: '#151D2C',
          950: '#0B0F19',
        },
        primary: {
          50: 'var(--primary-50, #F8FAFC)',
          100: 'var(--primary-100, #F1F5F9)',
          200: 'var(--primary-200, #E2E8F0)',
          300: 'var(--primary-300, #CBD5E1)',
          405: 'var(--primary-405, #64748B)',
          400: 'var(--primary-400, #94A3B8)',
          500: 'var(--primary-500, #475569)',
          600: 'var(--primary-600, #1E293B)',
          655: 'var(--primary-655, #0F172A)',
          750: 'var(--primary-750, #1E293B)',
          755: 'var(--primary-755, #1E293B)',
          700: 'var(--primary-700, #334155)',
          800: 'var(--primary-800, #0F172A)',
          900: 'var(--primary-900, #151D2C)',
          950: 'var(--primary-950, #0B0F19)',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        display: ['Sora', '"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out forwards',
        'slide-up': 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'slide-down': 'slideDown 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
