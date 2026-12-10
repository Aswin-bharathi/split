/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--bg-canvas) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface) / <alpha-value>)',
        surface2: 'rgb(var(--bg-surface-2) / <alpha-value>)',
        header: 'rgb(var(--bg-header) / <alpha-value>)',
        line: 'rgb(var(--border-subtle) / <alpha-value>)',
        lineStrong: 'rgb(var(--border-strong) / <alpha-value>)',
        ink: 'rgb(var(--text-primary) / <alpha-value>)',
        inkMuted: 'rgb(var(--text-secondary) / <alpha-value>)',
        inkSubtle: 'rgb(var(--text-muted) / <alpha-value>)',
        brand: 'rgb(var(--accent) / <alpha-value>)',
        brandSoft: 'var(--accent-soft)',
        brandText: 'rgb(var(--accent-text) / <alpha-value>)',
        positive: 'rgb(var(--positive) / <alpha-value>)',
        negative: 'rgb(var(--negative) / <alpha-value>)',
        background: 'rgb(var(--bg-canvas) / <alpha-value>)',
        card: 'rgb(var(--bg-surface) / <alpha-value>)',
        primary: '#10b981',
        secondary: '#059669',
        success: '#10b981',
        danger: '#e11d48'
      },
      boxShadow: {
        glow: '0 24px 80px rgba(16, 185, 129, 0.20)',
        card: '0 1px 3px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.04)'
      }
    }
  },
  plugins: []
};
