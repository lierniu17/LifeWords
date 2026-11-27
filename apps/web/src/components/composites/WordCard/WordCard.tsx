// Composites layer — one word as a card. Used at group end (md) and in the
// full session recap (lg). "lit" means the word was mastered this session.

export type WordCardVariant = "lit" | "pending";
export type WordCardSize = "lg" | "md";

export interface WordCardProps {
  word: string;
  variant?: WordCardVariant;
  size?: WordCardSize;
  className?: string;
}

const VARIANTS: Record<WordCardVariant, string> = {
  lit: "bg-neutral-bg-container border-neutral-border text-neutral-text-primary",
  pending: "bg-neutral-bg-container border-neutral-divider text-neutral-text-disabled",
};

const SIZES: Record<WordCardSize, string> = {
  lg: "h-32 w-24 type-h1",
  md: "h-[82px] w-16 type-h2",
};

export function WordCard({ word, variant = "lit", size = "lg", className }: WordCardProps) {
  const cue = variant === "lit" ? `${word}，已点亮` : `${word}，未点亮`;

  return (
    <div
      role="img"
      aria-label={cue}
      data-variant={variant}
      data-size={size}
      data-voice-cue={cue}
      className={[
        "inline-flex shrink-0 items-center justify-center rounded-sm border-2",
        VARIANTS[variant],
        SIZES[size],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span aria-hidden="true">{word}</span>
    </div>
  );
}
