import {
  BusFront,
  Palette,
  ShieldCheck,
  Church,
  House,
} from "lucide-react";

const GROUP_ICONS = {
  "Transport & Mobility": BusFront,
  Cultural: Palette,
  "Public Services & Safety": ShieldCheck,
  Religious: Church,
  "Settlement Pattern": House,
} as const;

export function IndicatorGroupIcon({ groupId }: { groupId: string }) {
  const Icon = GROUP_ICONS[groupId as keyof typeof GROUP_ICONS];
  if (!Icon) return null;
  return <Icon size={13} strokeWidth={1.9} aria-hidden="true" />;
}
