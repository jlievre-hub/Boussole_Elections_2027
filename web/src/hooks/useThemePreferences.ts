import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_UI_PREFERENCES,
  THEMES,
  type ColorMode,
  type MotionPreference,
  type ShapeStyle,
  type TextScale,
  type ThemeId,
  type UiPreferences,
} from "../styles/themes";

const STORAGE_KEY = "boussole2027_ui_prefs";

/**
 * Reads saved visual accessibility preferences from localStorage safely.
 * No political answers or user opinions are ever stored here.
 */
function readStoredPreferences(): UiPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_UI_PREFERENCES;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_UI_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;

    const validTheme = THEMES.some((t) => t.id === parsed.theme)
      ? (parsed.theme as ThemeId)
      : DEFAULT_UI_PREFERENCES.theme;

    const validMode: ColorMode =
      parsed.colorMode === "light" || parsed.colorMode === "dark" || parsed.colorMode === "system"
        ? parsed.colorMode
        : DEFAULT_UI_PREFERENCES.colorMode;

    const validScale: TextScale =
      parsed.textScale === "normal" || parsed.textScale === "large" || parsed.textScale === "xlarge"
        ? parsed.textScale
        : DEFAULT_UI_PREFERENCES.textScale;

    const validShape: ShapeStyle =
      parsed.shapeStyle === "fun" || parsed.shapeStyle === "soft" || parsed.shapeStyle === "sharp"
        ? parsed.shapeStyle
        : DEFAULT_UI_PREFERENCES.shapeStyle;

    const validMotion: MotionPreference =
      parsed.reducedMotion === "reduce" || parsed.reducedMotion === "system"
        ? parsed.reducedMotion
        : DEFAULT_UI_PREFERENCES.reducedMotion;

    return {
      theme: validTheme,
      colorMode: validMode,
      textScale: validScale,
      shapeStyle: validShape,
      reducedMotion: validMotion,
    };
  } catch {
    return DEFAULT_UI_PREFERENCES;
  }
}

/**
 * Syncs UI theme and accessibility preferences onto `document.documentElement`
 * `data-*` attributes and local storage.
 */
export function useThemePreferences() {
  const [preferences, setPreferences] = useState<UiPreferences>(readStoredPreferences);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", preferences.theme);
    root.setAttribute("data-color-mode", preferences.colorMode);
    root.setAttribute("data-text-scale", preferences.textScale);
    root.setAttribute("data-shape", preferences.shapeStyle);
    root.setAttribute("data-motion", preferences.reducedMotion);

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota or private browsing errors gracefully.
    }
  }, [preferences]);

  const updatePreference = useCallback(
    <K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => {
      setPreferences((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const resetPreferences = useCallback(() => {
    setPreferences(DEFAULT_UI_PREFERENCES);
  }, []);

  return {
    preferences,
    updatePreference,
    resetPreferences,
  };
}
