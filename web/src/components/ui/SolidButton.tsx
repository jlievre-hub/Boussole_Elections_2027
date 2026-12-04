import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";

interface SolidButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  colorVar?: string;
  children: ReactNode;
}

/**
 * Tactile flat-color primary button that can adapt its background to the active
 * dilemma's axis CSS variable without using gradients.
 */
export function SolidButton({
  colorVar,
  className = "",
  style,
  children,
  ...rest
}: SolidButtonProps) {
  const mergedStyle = {
    ...style,
    ...(colorVar ? { "--btn-bg": `var(${colorVar})` } : {}),
  } as CSSProperties;

  return (
    <button
      type="button"
      className={`btn-solid ${className}`.trim()}
      style={mergedStyle}
      {...rest}
    >
      {children}
    </button>
  );
}
