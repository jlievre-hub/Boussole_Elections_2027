import { useEffect, useRef, useState } from "react";
import {
  THEMES,
  type ColorMode,
  type MotionPreference,
  type ShapeStyle,
  type TextScale,
  type UiPreferences,
} from "../../styles/themes";

interface AccessibilityMenuProps {
  preferences: UiPreferences;
  onUpdate: <K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => void;
  onReset: () => void;
}

/**
 * Header button + native modal dialog enabling instant switching across color
 * themes, colorblind-safe Okabe-Ito, high-contrast AAA, light/dark mode, text
 * scaling, shape radius, and reduced motion.
 */
export function AccessibilityMenu({
  preferences,
  onUpdate,
  onReset,
}: AccessibilityMenuProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      dlg.showModal();
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen]);

  const colorThemes = THEMES.filter((t) => t.category === "couleurs");
  const a11yThemes = THEMES.filter((t) => t.category === "accessibilite");

  function renderThemeOption(theme: (typeof THEMES)[number]) {
    const selected = preferences.theme === theme.id;
    return (
      <button
        key={theme.id}
        type="button"
        onClick={() => onUpdate("theme", theme.id)}
        aria-pressed={selected}
        style={{
          width: "100%",
          textAlign: "left",
          padding: "0.65rem 0.85rem",
          borderRadius: "var(--radius-sm)",
          border: selected
            ? "2px solid var(--brand)"
            : "var(--border-width) solid var(--border)",
          backgroundColor: selected ? "var(--surface-subtle)" : "var(--surface)",
          color: "var(--text)",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
        }}
      >
        <div>
          <div style={{ fontSize: "0.85rem", fontWeight: 700 }}>{theme.name}</div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
            {theme.description}
          </div>
        </div>
        <span style={{ display: "inline-flex", gap: "0.25rem", flexShrink: 0 }} aria-hidden="true">
          {theme.swatches.map((hex) => (
            <span
              key={hex}
              style={{
                width: "12px",
                height: "12px",
                borderRadius: "999px",
                backgroundColor: hex,
                display: "inline-block",
              }}
            />
          ))}
        </span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        className="btn-secondary"
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
      >
        <span aria-hidden="true">🎨</span>
        <span>Accessibilité &amp; Thèmes</span>
      </button>

      <dialog
        ref={dialogRef}
        className="app-dialog"
        aria-labelledby="a11y-dialog-title"
        onClose={() => setIsOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setIsOpen(false);
        }}
      >
        <div style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1.15rem" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              paddingBottom: "0.75rem",
              borderBottom: "var(--border-width) solid var(--border)",
            }}
          >
            <div>
              <h2 id="a11y-dialog-title" style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
                Accessibilité &amp; Thèmes visuels
              </h2>
              <p style={{ margin: "0.2rem 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>
                Réglages enregistrés uniquement sur votre navigateur.
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsOpen(false)}
            >
              Fermer
            </button>
          </div>

          {/* Color Themes */}
          <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <legend style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.35rem" }}>
              Palettes couleurs
            </legend>
            {colorThemes.map(renderThemeOption)}
          </fieldset>

          {/* Accessibility Themes */}
          <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <legend style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.35rem" }}>
              Modes daltoniens &amp; malvoyants
            </legend>
            {a11yThemes.map(renderThemeOption)}
          </fieldset>

          {/* Fine controls: Color mode, Text scale, Shape, Motion */}
          <div className="grid-2">
            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Mode clair / sombre
              <select
                value={preferences.colorMode}
                onChange={(e) => onUpdate("colorMode", e.target.value as ColorMode)}
                style={{
                  padding: "0.45rem 0.6rem",
                  borderRadius: "var(--radius-sm)",
                  border: "var(--border-width) solid var(--border)",
                  backgroundColor: "var(--surface)",
                  color: "var(--text)",
                }}
              >
                <option value="system">Automatique (système)</option>
                <option value="light">Clair</option>
                <option value="dark">Sombre</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Taille du texte
              <select
                value={preferences.textScale}
                onChange={(e) => onUpdate("textScale", e.target.value as TextScale)}
                style={{
                  padding: "0.45rem 0.6rem",
                  borderRadius: "var(--radius-sm)",
                  border: "var(--border-width) solid var(--border)",
                  backgroundColor: "var(--surface)",
                  color: "var(--text)",
                }}
              >
                <option value="normal">Standard (100 %)</option>
                <option value="large">Agrandie (+12 %)</option>
                <option value="xlarge">Très grande (+24 %)</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Style des formes
              <select
                value={preferences.shapeStyle}
                onChange={(e) => onUpdate("shapeStyle", e.target.value as ShapeStyle)}
                style={{
                  padding: "0.45rem 0.6rem",
                  borderRadius: "var(--radius-sm)",
                  border: "var(--border-width) solid var(--border)",
                  backgroundColor: "var(--surface)",
                  color: "var(--text)",
                }}
              >
                <option value="fun">Arrondi Fun</option>
                <option value="soft">Doux</option>
                <option value="sharp">Éditorial Net</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.78rem", fontWeight: 700 }}>
              Animations
              <select
                value={preferences.reducedMotion}
                onChange={(e) => onUpdate("reducedMotion", e.target.value as MotionPreference)}
                style={{
                  padding: "0.45rem 0.6rem",
                  borderRadius: "var(--radius-sm)",
                  border: "var(--border-width) solid var(--border)",
                  backgroundColor: "var(--surface)",
                  color: "var(--text)",
                }}
              >
                <option value="system">Selon le système</option>
                <option value="reduce">Animations réduites</option>
              </select>
            </label>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
              paddingTop: "0.5rem",
              borderTop: "var(--border-width) solid var(--border)",
            }}
          >
            <button type="button" className="btn-ghost" onClick={onReset}>
              Réinitialiser (Pop Civique)
            </button>
            <button type="button" className="btn-solid" onClick={() => setIsOpen(false)}>
              Appliquer
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
