import type { ComponentType, ReactNode } from "react";
import { RiInformationFill } from "@remixicon/react";
import {
  StatCards,
  type Stat,
} from "@/components/application/dashboard/stat-cards";

interface StatsCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: string;
  icon?: ReactNode;
}

type StatIcon = NonNullable<Stat["icon"]>;

export function StatsCard({
  title,
  value,
  subtitle,
  trend,
  icon,
}: StatsCardProps) {
  // The BoardUI stat card takes an icon component reference; keep the stub's
  // ReactNode prop compatible by wrapping rendered nodes (or passing a ref).
  const StatIcon: StatIcon =
    typeof icon === "function"
      ? (icon as StatIcon)
      : icon
        ? () => <>{icon}</>
        : RiInformationFill;

  const stats: Stat[] = [
    {
      icon: StatIcon,
      label: title,
      value: String(value),
      delta: trend ?? "—",
      deltaColor: !trend
        ? "neutral"
        : trend.startsWith("-")
          ? "rose"
          : "lime",
      caption: subtitle ?? "",
      tone: "blue",
    },
  ];

  return <StatCards variant="footer" stats={stats} columns={1} />;
}
