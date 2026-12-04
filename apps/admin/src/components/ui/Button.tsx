import type { ButtonHTMLAttributes, FC } from "react";
import { Button as BoardButton } from "@/components/base/buttons/button";
import { SpinnerGlyph } from "@/components/base/spinner/spinner";
import { cx } from "@/utils/cx";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
  isLoading?: boolean;
}

const VARIANTS = {
  primary: "primary",
  secondary: "secondary",
  danger: "danger",
  ghost: "ghost",
  // BoardUI's secondary button is the outlined (white fill + border) style.
  outline: "secondary",
} as const;

const SIZES = {
  sm: "small",
  md: "medium",
  lg: "medium",
} as const;

function LoadingIcon() {
  return <SpinnerGlyph size="sm" className="text-current" />;
}

export const Button: FC<ButtonProps> = ({
  className,
  variant = "primary",
  size = "md",
  isLoading = false,
  disabled,
  children,
  ...props
}) => (
  <BoardButton
    {...props}
    variant={VARIANTS[variant]}
    size={SIZES[size]}
    leadingIcon={isLoading ? LoadingIcon : undefined}
    disabled={disabled || isLoading}
    aria-busy={isLoading || undefined}
    className={cx(size === "lg" && "h-10 rounded-2xl", className)}
  >
    {children}
  </BoardButton>
);
