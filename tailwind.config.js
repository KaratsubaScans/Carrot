import colors from 'tailwindcss/colors.js';
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    fontSize: { xs:'.75rem', sm:'.875rem', tiny:'.875rem', base:'18px', lg:'22px', xl:'32px', '2xl':'1.5rem', '3xl':'1.875rem', '4xl':'2.25rem', '5xl':'3rem', '6xl':'4rem', '7xl':'5rem' },
    extend: { colors: { gray: colors.slate, primaryColour:'var(--primaryColour)', secondaryColour:'var(--secondaryColour)', backgroundColour:'var(--backgroundColour)', panelBackgroundColour:'var(--panelBackgroundColour)' } },
  },
  plugins: [],
};
