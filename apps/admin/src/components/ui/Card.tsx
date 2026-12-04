import type { FC, HTMLAttributes, ReactNode } from "react";
import { cx } from "@/utils/cx";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
}

export const Card: FC<CardProps> = ({ children, className, ...props }) => (
  <div
    className={cx(
      "rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);
