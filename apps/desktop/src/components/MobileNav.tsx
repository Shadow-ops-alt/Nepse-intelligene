import { Icon } from "./icons";

const ITEMS: Array<{
  path: string;
  label: string;
  icon: keyof typeof Icon;
}> = [
  { path: "/mobile", label: "Home", icon: "Logo" },
  { path: "/market", label: "Market", icon: "Market" },
  { path: "/stocks-pro", label: "Stocks", icon: "Alert" },
  { path: "/screens", label: "Screens", icon: "Screener" },
  { path: "/key-levels", label: "Levels", icon: "ArrowUp" },
];

/** Bottom navigation shown only inside the Android shell. */
export function MobileNav({
  route,
  onNavigate,
  onMenu,
}: {
  route: string;
  onNavigate: (path: string) => void;
  onMenu: () => void;
}) {
  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {ITEMS.map((item) => {
        const ItemIcon = Icon[item.icon];
        const active =
          route === item.path || route.startsWith(`${item.path}/`);
        return (
          <button
            key={item.path}
            type="button"
            className={`mobile-nav-item ${active ? "mobile-nav-active" : ""}`}
            aria-current={active ? "page" : undefined}
            onClick={() => onNavigate(item.path)}
          >
            <ItemIcon />
            <span>{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        className="mobile-nav-item"
        onClick={onMenu}
        aria-label="Open the full menu"
      >
        <Icon.PanelLeft />
        <span>Menu</span>
      </button>
    </nav>
  );
}
