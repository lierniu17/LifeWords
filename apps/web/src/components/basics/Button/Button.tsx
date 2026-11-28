// Basics layer — domain-agnostic, props in / callbacks out, no data fetching.
//
// DESIGN.md components.basics.Button: the minimum clickable unit and the only
// primary action on a screen. Touch height never drops below 64px.

import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "lg" | "md";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Primary actions fill the column; secondary and ghost stay inline. */
  fullWidth?: boolean;
  /** Decorative leading icon, e.g. a react-icons element. */
  icon?: ReactNode;
  children?: ReactNode;
}

// Token names come straight from DESIGN.md's semantic slots. No `dark:`
// variants: this product deliberately ships light only (DESIGN.md §5).
const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-primary-6 text-neutral-bg-container border-primary-6 hover:bg-primary-5 hover:border-primary-5 active:bg-primary-7 active:border-primary-7",
  secondary:
    "bg-neutral-bg-container text-primary-6 border-primary-6 hover:bg-primary-1 active:bg-primary-1",
  ghost:
    "bg-transparent text-neutral-text-secondary border-transparent hover:bg-neutral-divider active:bg-neutral-divider",
};

// min-h rather than h so a two-line label can never squeeze the touch target
// below the 64px floor.
const SIZES: Record<ButtonSize, string> = {
  lg: "min-h-[72px] px-lg type-body-lg",
  md: "min-h-16 px-md type-body-md",
};

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  icon,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      data-variant={variant}
      data-size={size}
      className={[
        "inline-flex items-center justify-center gap-xs rounded-sm border-2",
        "font-semibold transition-[transform,background-color,border-color] duration-200",
        "active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2",
        "focus-visible:outline-primary-6 disabled:cursor-not-allowed",
        "disabled:border-transparent disabled:bg-neutral-divider disabled:text-neutral-text-disabled",
        VARIANTS[variant],
        SIZES[size],
        fullWidth ? "w-full" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}
