/**
 * Declarative registry of visual themes and accessibility preferences.
 * Adding a new theme only requires adding an entry here and its CSS variables
 * block in `tokens.css`—zero business or screen code changes needed.
 */

export type ThemeId =
  | "pop-civic"
  | "mint-lavender"
  | "tricolore-pop"
  | "colorblind"
  | "high-contrast";

export type ColorMode = "system" | "light" | "dark";
export type TextScale = "normal" | "large" | "xlarge";
export type ShapeStyle = "fun" | "soft" | "sharp";
export type MotionPreference = "system" | "reduce";

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  category: "couleurs" | "accessibilite";
  usePatternDistinction: boolean;
  swatches: [string, string, string];
  brandHex: string;
  axisHexes: [string, string, string, string, string, string];
}

export interface UiPreferences {
  theme: ThemeId;
  colorMode: ColorMode;
  textScale: TextScale;
  shapeStyle: ShapeStyle;
  reducedMotion: MotionPreference;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  theme: "pop-civic",
  colorMode: "system",
  textScale: "normal",
  shapeStyle: "fun",
  reducedMotion: "system",
};

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: "pop-civic",
    name: "Pop Civique",
    description: "Couleurs franches par thème, ton dynamique et lisible (défaut).",
    category: "couleurs",
    usePatternDistinction: false,
    swatches: ["#4f46e5", "#047857", "#c2410c"],
    brandHex: "#4f46e5",
    axisHexes: ["#db2777", "#047857", "#b45309", "#4f46e5", "#0e7490", "#c2410c"],
  },
  {
    id: "mint-lavender",
    name: "Menthe & Lavande",
    description: "Palette fraîche violet, turquoise et corail doux.",
    category: "couleurs",
    usePatternDistinction: false,
    swatches: ["#7c3aed", "#0f766e", "#e11d48"],
    brandHex: "#7c3aed",
    axisHexes: ["#e11d48", "#0f766e", "#b45309", "#7c3aed", "#0369a1", "#4d7c0f"],
  },
  {
    id: "tricolore-pop",
    name: "Tricolore Pop",
    description: "Bleu cobalt, framboise et émeraude inspirés des couleurs civiques.",
    category: "couleurs",
    usePatternDistinction: false,
    swatches: ["#1d4ed8", "#047857", "#be123c"],
    brandHex: "#1d4ed8",
    axisHexes: ["#be123c", "#047857", "#b45309", "#1d4ed8", "#4338ca", "#0e7490"],
  },
  {
    id: "colorblind",
    name: "Daltonien (Okabe-Ito)",
    description: "Palette universelle adaptée protanopie, deutéranopie et tritanopie + motifs.",
    category: "accessibilite",
    usePatternDistinction: true,
    swatches: ["#0072B2", "#009E73", "#E69F00"],
    brandHex: "#0072B2",
    axisHexes: ["#CC79A7", "#009E73", "#E69F00", "#0072B2", "#56B4E9", "#D55E00"],
  },
  {
    id: "high-contrast",
    name: "Contraste élevé (Malvoyants)",
    description: "Contraste AAA >= 7:1, bordures épaisses et zéro transparence.",
    category: "accessibilite",
    usePatternDistinction: true,
    swatches: ["#0033cc", "#006633", "#993300"],
    brandHex: "#0033cc",
    axisHexes: ["#99004d", "#006633", "#804000", "#0033cc", "#005580", "#992600"],
  },
];

/**
 * Looks up a theme configuration by id, falling back to Pop Civique when unknown.
 */
export function getThemeDefinition(themeId: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === themeId) ?? THEMES[0];
}
