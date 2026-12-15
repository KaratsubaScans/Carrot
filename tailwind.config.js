import colors from 'tailwindcss/colors.js';
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    fontSize: { xs:'.75rem', sm:'.875rem', tiny:'.875rem', base:'1rem', lg:'1.125rem', xl:'1.375rem', '2xl':'1.625rem', '3xl':'2rem', '4xl':'2.375rem', '5xl':'3rem', '6xl':'4rem', '7xl':'5rem' },
    extend: {
      colors: {
        gray: colors.slate,
        primaryColour: 'var(--primaryColour)',
        secondaryColour: 'var(--secondaryColour)',
        backgroundColour: 'var(--backgroundColour)',
        panelBackgroundColour: 'var(--panelBackgroundColour)',
        accent: 'var(--accent)',
        textOnBackground: 'var(--textOnBackground)',
        textOnPanel: 'var(--textOnPanel)',
        mutedOnBackground: 'var(--mutedOnBackground)',
        mutedOnPanel: 'var(--mutedOnPanel)',
      },
      boxShadow: {
        sm2: 'var(--shadow-sm)',
        md2: 'var(--shadow-md)',
        lg2: 'var(--shadow-lg)',
        accent: 'var(--shadow-accent)',
      },
      borderRadius: { card: 'var(--radius)', cardlg: 'var(--radius-lg)' },
      transitionTimingFunction: {
        out2: 'var(--ease-out)',
        spring: 'var(--ease-spring)',
      },
    },
  },
  plugins: [],
};
