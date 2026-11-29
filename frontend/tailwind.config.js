/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: {
          primary: 'rgb(var(--bg-primary) / <alpha-value>)',
          secondary: 'rgb(var(--bg-secondary) / <alpha-value>)',
          navy: 'rgb(var(--bg-navy) / <alpha-value>)',
          card: 'rgb(var(--bg-card) / <alpha-value>)',
          'card-hover': 'rgb(var(--bg-card-hover) / <alpha-value>)',
          sidebar: 'rgb(var(--bg-sidebar) / <alpha-value>)',
        },
        accent: {
          cyan: 'rgb(var(--accent-cyan) / <alpha-value>)',
          blue: 'rgb(var(--accent-blue) / <alpha-value>)',
          purple: 'rgb(var(--accent-purple) / <alpha-value>)',
          violet: 'rgb(var(--accent-purple) / <alpha-value>)',
          amber: 'rgb(var(--accent-amber) / <alpha-value>)',
          info: 'rgb(var(--accent-info) / <alpha-value>)',
        },
        text: {
          primary: 'rgb(var(--text-primary) / <alpha-value>)',
          secondary: 'rgb(var(--text-secondary) / <alpha-value>)',
          muted: 'rgb(var(--text-muted) / <alpha-value>)',
        },
        border: {
          subtle: 'rgb(var(--border-subtle) / <alpha-value>)',
          strong: 'rgb(var(--border-strong) / <alpha-value>)',
        },
        severity: {
          success: 'rgb(var(--severity-success) / <alpha-value>)',
          warning: 'rgb(var(--severity-warning) / <alpha-value>)',
          critical: 'rgb(var(--severity-critical) / <alpha-value>)',
          missing: 'rgb(var(--severity-missing) / <alpha-value>)',
          uncertain: 'rgb(var(--severity-uncertain) / <alpha-value>)',
        },
        surface: {
          primary: 'rgb(var(--surface-primary) / <alpha-value>)',
        },
        /* Light-Blue HUD semantic shortcuts */
        hud: {
          bg:       '#050509',
          panel:    '#0B1020',
          elevated: '#11152F',
          ice:      '#7DD3FC',
          cyan:     '#48C7F2',
          electric: '#4169F5',
          amber:    '#F5A623',
          red:      '#FF4D4D',
          border:   'rgba(125,211,252,0.28)',
        },
      },
      fontFamily: {
        sans:     ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display:  ['Rajdhani', 'Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono:     ['JetBrains Mono', 'Share Tech Mono', 'ui-monospace', 'monospace'],
        hud:      ['"Share Tech Mono"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
        rajdhani: ['Rajdhani', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'glow-cyan':   '0 0 12px rgba(125,211,252,0.45)',
        'glow-ice':    '0 0 12px rgba(125,211,252,0.45), 0 0 24px rgba(72,199,242,0.18)',
        'glow-blue':   '0 0 14px rgba(65,105,245,0.4)',
        'glow-purple': '0 4px 20px rgb(var(--accent-purple) / 0.2)',
        'glow-amber':  '0 0 10px rgba(245,166,35,0.4)',
        'glow-red':    '0 0 10px rgba(255,77,77,0.4)',
        'glass':       '0 14px 40px -10px rgba(5, 12, 32, 0.14)',
        'card':        '0 1px 3px rgba(15, 23, 42, 0.05), 0 10px 26px -8px rgba(15, 23, 42, 0.08)',
        'card-hover':  '0 8px 24px -6px rgba(15, 23, 42, 0.1), 0 18px 40px -12px rgba(125,211,252,0.2)',
        'elevated':    '0 20px 50px -12px rgba(5, 5, 9, 0.4)',
      },
      animation: {
        'pulse-slow':  'pulse 3s ease-in-out infinite',
        'float':       'float 6s ease-in-out infinite',
        'shimmer':     'shimmer 1.8s ease-in-out infinite',
        'fade-up':     'fadeUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'slide-in':    'slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'scale-in':    'scaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'scan-line':   'scanLine 4s linear infinite',
        'neon-pulse':  'neonPulse 2s ease-in-out infinite',
        'blink-cursor':'blinkCursor 1s step-end infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%':       { transform: 'translateY(-12px)' },
        },
        shimmer: {
          '0%':   { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        fadeUp: {
          from: { opacity: '0', transform: 'translateY(16px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          from: { opacity: '0', transform: 'translateX(-20px)' },
          to:   { opacity: '1', transform: 'translateX(0)' },
        },
        scaleIn: {
          from: { opacity: '0', transform: 'scale(0.95)' },
          to:   { opacity: '1', transform: 'scale(1)' },
        },
        scanLine: {
          '0%':   { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100vh)' },
        },
        neonPulse: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(125,211,252,0.4)' },
          '50%':       { boxShadow: '0 0 18px rgba(125,211,252,0.75), 0 0 32px rgba(72,199,242,0.3)' },
        },
        blinkCursor: {
          '0%, 100%': { opacity: '1' },
          '50%':       { opacity: '0' },
        },
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic':  'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
        'mesh-gradient':   'linear-gradient(135deg, rgb(var(--bg-primary)) 0%, rgb(var(--bg-secondary)) 55%, rgb(var(--bg-navy)) 100%)',
        'hud-grid':
          'linear-gradient(rgba(125,211,252,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(125,211,252,0.07) 1px, transparent 1px)',
      },
      backgroundSize: {
        'hud-grid': '32px 32px',
      },
    },
  },
  plugins: [],
};
