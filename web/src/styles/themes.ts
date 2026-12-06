/**
 * Declarative registry of visual themes and accessibility preferences.
 * Kept in sync with WCAG AA/AAA verified palettes in `tokens.css`.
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
    description: "Couleurs franches par thème, contraste AA vérifié (défaut).",
    category: "couleurs",
    usePatternDistinction: false,
    swatches: ["#4338ca", "#046c4e", "#b53808"],
    brandHex: "#4338ca",
    axisHexes: ["#be185d", "#046c4e", "#9a4508", "#4338ca", "#0b647d", "#b53808"],
  },
  {
    id: "mint-lavender",
    name: "Menthe & Lavande",
    description: "Palette fraîche violet, turquoise et framboise.",
    category: "couleurs",
    usePatternDistinction: false,
    swatches: ["#6d28d9", "#0d6962", "#be123c"],
    brandHex: "#6d28d9",
    axisHexes: ["#be123c", "#0d6962", "#9a4508", "#6d28d9", "#035d8f", "#3f6a0b"],
  },
  {
    id: "tricolore-pop",
    name: "Tricolore Pop",
    description: "Bleu cobalt, carmin et émeraude inspirés des couleurs civiques.",
    category: "couleurs",
    usePatternDistinction: false,
    swatches: ["#1d4ed8", "#046c4e", "#b31237"],
    brandHex: "#1d4ed8",
    axisHexes: ["#b31237", "#046c4e", "#9a4508", "#1d4ed8", "#3730a3", "#0b647d"],
  },
  {
    id: "colorblind",
    name: "Daltonien (Okabe-Ito)",
    description: "Palette universelle protanopie, deutéranopie et tritanopie + motifs.",
    category: "accessibilite",
    usePatternDistinction: true,
    swatches: ["#005c94", "#009e73", "#e69f00"],
    brandHex: "#005c94",
    axisHexes: ["#cc79a7", "#009e73", "#e69f00", "#3a9ad9", "#56b4e9", "#d55e00"],
  },
  {
    id: "high-contrast",
    name: "Contraste élevé (Malvoyants)",
    description: "Contraste AAA >= 7:1, bordures épaisses, motifs et zéro transparence.",
    category: "accessibilite",
    usePatternDistinction: true,
    swatches: ["#0033cc", "#004d26", "#8c2300"],
    brandHex: "#0033cc",
    axisHexes: ["#8f0047", "#004d26", "#753b00", "#0033cc", "#004e75", "#8c2300"],
  },
];

/**
 * Looks up a theme configuration by id, falling back to Pop Civique when unknown.
 */
export function getThemeDefinition(themeId: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === themeId) ?? THEMES[0];
}
