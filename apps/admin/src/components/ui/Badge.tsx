import type { FC, HTMLAttributes, ReactNode } from "react";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { cx } from "@/utils/cx";

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: "success" | "warning" | "danger" | "brand" | "gray";
  children: ReactNode;
}

const COLORS: Record<string, ChipColor> = {
  success: "lime",
  warning: "yellow",
  danger: "rose",
  brand: "blue",
  gray: "neutral",
};

export const Badge: FC<BadgeProps> = ({
  variant = "gray",
  className,
  children,
  ...props
}) => (
  <Chip {...props} variant="caption" color={COLORS[variant]} className={cx(className)}>
    {children}
  </Chip>
);
