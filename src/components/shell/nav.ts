import { Calendar, House, List, type LucideIcon, Search } from "lucide-react";

export type NavKey = "home" | "lists" | "calendar" | "discover" | "profile";

export const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  href: string;
  icon: LucideIcon;
}> = [
  { key: "home", label: "Home", href: "/dashboard", icon: House },
  { key: "lists", label: "Lists", href: "/lists", icon: List },
  { key: "calendar", label: "Calendar", href: "/calendar", icon: Calendar },
  { key: "discover", label: "Discover", href: "/search", icon: Search },
];

const SECTIONS: Array<[path: string, key: NavKey]> = [
  ["/dashboard", "home"],
  ["/activity", "home"],
  ["/lists", "lists"],
  ["/calendar", "calendar"],
  ["/search", "discover"],
  ["/profile", "profile"],
  ["/series-finale", "profile"],
];

/** The navigation item a page belongs to, or null for none. */
export function navKeyFor(pathname: string): NavKey | null {
  const section = SECTIONS.find(
    ([path]) => pathname === path || pathname.startsWith(`${path}/`),
  );
  return section ? section[1] : null;
}
