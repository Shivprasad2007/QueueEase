/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter Variable', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        navy: {
          50: '#f3f6fb',
          100: '#e5ecf6',
          200: '#c8d6e9',
          300: '#9db6d3',
          400: '#6b8fb8',
          500: '#4a709e',
          600: '#385984',
          700: '#2f486b',
          800: '#293d59',
          900: '#0b1f3a',
          950: '#071426',
        },
        royal: {
          50: '#eef4ff',
          100: '#dbe7ff',
          200: '#bfd3ff',
          300: '#93b4ff',
          400: '#608bff',
          500: '#3b66f5',
          600: '#2548e8',
          700: '#1d39d4',
          800: '#1e31aa',
          900: '#1f2f86',
          950: '#172056',
        },
        surface: {
          25: '#fbfcfe',
          50: '#f5f7fb',
          100: '#eef2f8',
          200: '#e3e9f2',
        },
        ink: {
          DEFAULT: '#101828',
          muted: '#475467',
          soft: '#667085',
          faint: '#98a2b3',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 1px 3px rgba(16, 24, 40, 0.06)',
        soft: '0 4px 12px rgba(16, 24, 40, 0.06)',
        raised: '0 12px 32px rgba(16, 24, 40, 0.10)',
        pop: '0 20px 48px rgba(11, 31, 58, 0.18)',
        sidebar: 'inset -1px 0 0 rgba(255, 255, 255, 0.06)',
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1rem',
        '3xl': '1.25rem',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in': {
          from: { opacity: '0', transform: 'translateX(12px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
        'pulse-dot': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.55', transform: 'scale(0.9)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 180ms ease-out',
        'slide-up': 'slide-up 260ms ease-out',
        'slide-in': 'slide-in 260ms ease-out',
        'pulse-dot': 'pulse-dot 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
