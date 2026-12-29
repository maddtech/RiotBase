import React from "react";
import { BookUser, Compass, ShoppingBag, Wallet } from "lucide-react";
import type { Band } from "../api/client";

export type ModuleKey = "ledger" | "rolodex" | "merch" | "tour";

export interface BandModuleDefinition {
  key: ModuleKey;
  name: string;
  shortLabel: string;
  description: string;
  to: string;
  plannedVersion: string;
  available: boolean;
  icon: React.ComponentType<{ className?: string }>;
  /**
   * Lazy-loaded page component (e.g. React.lazy(() => import("./ledger/LedgerPage"))).
   * Populated as each module ships in v1.2.0–v1.5.0.
   */
  component?: React.LazyExoticComponent<React.ComponentType>;
}

/**
 * Central frontend registry for optional band modules.
 * Core navigation stays independent of module code; when a module is marked
 * available and enabled for the active band, App.tsx automatically mounts its
 * lazy-loaded route and adds it to the desktop sidebar and mobile slide-out drawer.
 */
export const MODULE_REGISTRY: BandModuleDefinition[] = [
  {
    key: "ledger",
    name: "Band Fund & Reimbursements",
    shortLabel: "Ledger",
    description:
      "Track shared band income, expenses, member contributions, expense submissions, and reimbursements with integer-cent precision.",
    to: "/ledger",
    plannedVersion: "v1.2.0",
    available: true,
    icon: Wallet,
    component: React.lazy(() => import("./ledger/LedgerPage")),
  },
  {
    key: "rolodex",
    name: "DIY Rolodex & Scene Networking",
    shortLabel: "Rolodex",
    description:
      "Private directory of promoters, talent buyers, sound engineers, photographers, press, and sister bands with regional bill-building and booking outreach tracking.",
    to: "/rolodex",
    plannedVersion: "v1.3.0",
    available: true,
    icon: BookUser,
    component: React.lazy(() => import("./rolodex/RolodexPage")),
  },
  {
    key: "merch",
    name: "Merch Inventory & Show Sales",
    shortLabel: "Merch",
    description:
      "Manage shirts, vinyl, patches, and variant stock counts with mobile show-night sales tallying.",
    to: "/merch",
    plannedVersion: "v1.4.0",
    available: false,
    icon: ShoppingBag,
  },
  {
    key: "tour",
    name: "Short Tour Planner & Day Sheets",
    shortLabel: "Tour",
    description:
      "Group multi-day gig runs with drive-time notes, lodging info, and printable mobile day sheets.",
    to: "/tour",
    plannedVersion: "v1.5.0",
    available: false,
    icon: Compass,
  },
];

export const MODULE_BY_KEY: Record<ModuleKey, BandModuleDefinition> =
  MODULE_REGISTRY.reduce(
    (acc, mod) => {
      acc[mod.key] = mod;
      return acc;
    },
    {} as Record<ModuleKey, BandModuleDefinition>,
  );

export function isModuleEnabled(
  band: Band | null | undefined,
  key: ModuleKey,
): boolean {
  const def = MODULE_BY_KEY[key];
  if (!def || !def.available) return false;
  return Boolean(band?.enabled_modules?.[key]);
}

export function getEnabledModules(
  band: Band | null | undefined,
): BandModuleDefinition[] {
  return MODULE_REGISTRY.filter((mod) => isModuleEnabled(band, mod.key));
}
