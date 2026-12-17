import type { DesktopTheme } from '@/themes/types'

import { defaultThemeName, themeAllowed } from '.'

// ReQurv One's look, from its own design tokens (`requrv-one/DESIGN.md` and
// `app/assets/css/main.css`): a graphite ground, ONE violet signal, Manrope
// only, dark by decision — the product has no light mode, so both palettes are
// the dark one and the theme never renders light.
//
// Palette (verbatim from the tokens): graphite-950 #0e0e11 ground, #08080a
// muted ground, #17171b elevated, #232329 accented; violet-500 #bb4bff is the
// live signal and violet-600 #aa28f5 the solid fill (violet-500 with white text
// is 3.77:1, violet-600 is 4.85:1 and clears AA); fuchsia #ff27dc is the
// declared second signal, held back; text #ececf1 / #a3a3ae / #7a7a84.
const DARK: DesktopTheme['colors'] = {
  background: '#0e0e11',
  foreground: '#ececf1',
  card: '#17171b',
  cardForeground: '#ececf1',
  muted: '#232329',
  mutedForeground: '#a3a3ae',
  popover: '#17171b',
  popoverForeground: '#ececf1',
  primary: '#aa28f5',
  primaryForeground: '#ffffff',
  secondary: '#232329',
  secondaryForeground: '#ececf1',
  accent: '#232329',
  accentForeground: '#ececf1',
  border: '#2a2a31',
  input: '#2a2a31',
  ring: '#bb4bff',
  midground: '#bb4bff',
  midgroundForeground: '#0e0e11',
  destructive: '#b3261e',
  destructiveForeground: '#ffffff',
  sidebarBackground: '#08080a',
  sidebarBorder: '#232329',
  userBubble: '#232329',
  userBubbleBorder: '#2a2a31'
}

// Dark-only by design: `colors` (the light slot) carries the same palette, so a
// machine set to light still paints ReQurv One's ground rather than inventing a
// light mode the product does not have.
const LIGHT: DesktopTheme['colors'] = DARK

// Manrope ships in the app bundle (public/reagent/fonts, OFL 1.1) as the
// self-hosted variable font, so the theme never waits on the network.
export const REQURV_THEME: DesktopTheme = {
  name: 'requrv',
  label: 'ReQurv One',
  description: 'ReQurv One: graphite ground, one violet signal, Manrope',
  colors: LIGHT,
  darkColors: DARK,
  typography: {
    fontSans:
      '"Manrope", ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif, ' +
      '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", emoji',
    fontUrl: `${import.meta.env.BASE_URL}reagent/fonts/manrope.css`
  }
}

const DISTRIBUTION_THEMES: Record<string, DesktopTheme> = { requrv: REQURV_THEME }

/** The built-in themes this distribution adds to `BUILTIN_THEMES`. Upstream adds none. */
export function distributionThemes(): Record<string, DesktopTheme> {
  return Object.fromEntries(Object.entries(DISTRIBUTION_THEMES).filter(([name]) => themeAllowed(name)))
}

/** The default theme this distribution names, or undefined for upstream's `nous`. */
export function distributionDefaultTheme(): string | undefined {
  return defaultThemeName()
}
