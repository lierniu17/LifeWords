// Basics layer — a line icon wrapper. 32/48px, 2.5px stroke (DESIGN.md §5).
//
// Every non-decorative icon needs a spoken label: an icon alone must never be
// the only way a state is conveyed (AC-UI-7).

import type { ReactNode } from "react";

export type IconSize = 32 | 48;

interface IconBaseProps {
  /** A react-icons element (Feather line icons are the intended set). */
  children: ReactNode;
  size?: IconSize;
  className?: string;
}

/** Pass `label` for meaningful icons; `decorative` removes them from the tree. */
export type IconProps = IconBaseProps &
  ({ decorative: true; label?: never } | { decorative?: false; label: string });

const SIZES: Record<IconSize, string> = {
  32: "size-8",
  48: "size-12",
};

export function Icon(props: IconProps) {
  const { children, size = 32, className } = props;
  const decorative = props.decorative === true;
  const label = props.decorative === true ? undefined : props.label;

  return (
    <span
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
      data-size={size}
      className={[
        "inline-flex shrink-0 items-center justify-center",
        "[&>svg]:size-full [&>svg]:stroke-[2.5]",
        SIZES[size],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}
