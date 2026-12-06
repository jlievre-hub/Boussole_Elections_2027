/**
 * Pre-hydration visual preferences initializer preventing flash of unstyled
 * content (FOUC) while keeping strict CSP (`script-src 'self'`, zero inline JS).
 *
 * Uses `Object.prototype.hasOwnProperty.call` for every allowlist lookup so
 * prototype keys (`toString`, `constructor`, etc.) can never pass validation.
 * Reads only visual accessibility preferences from `localStorage`—never
 * political answers or personal quiz data.
 */
(function initThemePreferences() {
  var hasOwn = Object.prototype.hasOwnProperty;
  var VALID_THEMES = {
    "pop-civic": false,
    "mint-lavender": false,
    "tricolore-pop": false,
    "colorblind": true,
    "high-contrast": true
  };
  var VALID_MODES = { system: 1, light: 1, dark: 1 };
  var VALID_SCALES = { normal: 1, large: 1, xlarge: 1 };
  var VALID_SHAPES = { fun: 1, soft: 1, sharp: 1 };
  var VALID_MOTION = { system: 1, reduce: 1 };

  try {
    var raw = window.localStorage.getItem("boussole2027_ui_prefs");
    if (!raw) return;
    var prefs = JSON.parse(raw);
    if (!prefs || typeof prefs !== "object") return;
    var root = document.documentElement;

    if (typeof prefs.theme === "string" && hasOwn.call(VALID_THEMES, prefs.theme)) {
      root.setAttribute("data-theme", prefs.theme);
      root.setAttribute("data-patterns", VALID_THEMES[prefs.theme] ? "on" : "off");
    }
    if (typeof prefs.colorMode === "string" && hasOwn.call(VALID_MODES, prefs.colorMode)) {
      root.setAttribute("data-color-mode", prefs.colorMode);
    }
    if (typeof prefs.textScale === "string" && hasOwn.call(VALID_SCALES, prefs.textScale)) {
      root.setAttribute("data-text-scale", prefs.textScale);
    }
    if (typeof prefs.shapeStyle === "string" && hasOwn.call(VALID_SHAPES, prefs.shapeStyle)) {
      root.setAttribute("data-shape", prefs.shapeStyle);
    }
    if (typeof prefs.reducedMotion === "string" && hasOwn.call(VALID_MOTION, prefs.reducedMotion)) {
      root.setAttribute("data-motion", prefs.reducedMotion);
    }
  } catch (_err) {
    // Ignore private-browsing storage restrictions safely.
  }
})();
