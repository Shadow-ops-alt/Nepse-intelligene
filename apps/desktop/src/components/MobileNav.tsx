import { useEffect, useState } from "react";
import { Icon } from "./icons";

export interface MobileNavExtra {
  path: string;
  label: string;
  icon: keyof typeof Icon;
}

const ITEMS: Array<{
  path: string;
  label: string;
  icon: keyof typeof Icon;
}> = [
  { path: "/dashboard", label: "Home", icon: "Logo" },
  { path: "/market", label: "Market", icon: "Market" },
  { path: "/stocks-pro", label: "Stocks", icon: "Alert" },
  { path: "/screens", label: "Screens", icon: "Screener" },
  { path: "/key-levels", label: "Levels", icon: "ArrowUp" },
];

/** Bottom navigation shown inside the Android shell and at phone widths. */
export function MobileNav({
  route,
  extras,
  onNavigate,
  onMenu,
}: {
  route: string;
  extras: MobileNavExtra[];
  onNavigate: (path: string) => void;
  onMenu: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setMoreOpen(false);
  }, [route]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [moreOpen]);

  const moreActive =
    moreOpen || extras.some((item) => route.startsWith(item.path));

  const navigate = (path: string) => {
    setMoreOpen(false);
    onNavigate(path);
  };

  return (
    <>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {ITEMS.map((item) => {
          const ItemIcon = Icon[item.icon];
          const active =
            route === item.path ||
            route.startsWith(`${item.path}/`) ||
            (item.path === "/dashboard" && route === "/mobile");
          return (
            <button
              key={item.path}
              type="button"
              className={`mobile-nav-item ${active ? "mobile-nav-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(item.path)}
            >
              <ItemIcon />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`mobile-nav-item ${moreActive ? "mobile-nav-active" : ""}`}
          aria-expanded={moreOpen}
          aria-controls="mobile-more-sheet"
          onClick={() => setMoreOpen((open) => !open)}
        >
          <Icon.More />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <>
          <button
            type="button"
            className="mobile-more-scrim"
            aria-label="Close more navigation"
            onClick={() => setMoreOpen(false)}
          />
          <section
            className="mobile-more-sheet"
            id="mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="More navigation"
          >
            <header className="mobile-more-head">
              <div>
                <strong>More</strong>
                <span>Every tool, one tap away</span>
              </div>
              <button
                type="button"
                className="mobile-more-close"
                aria-label="Close more navigation"
                onClick={() => setMoreOpen(false)}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </header>
            <div className="mobile-more-grid">
              {extras.map((item) => {
                const ItemIcon = Icon[item.icon];
                const active = route.startsWith(item.path);
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`mobile-more-item ${
                      active ? "mobile-more-active" : ""
                    }`}
                    onClick={() => navigate(item.path)}
                  >
                    <span className="mobile-more-icon">
                      <ItemIcon />
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="mobile-more-menu"
              onClick={() => {
                setMoreOpen(false);
                onMenu();
              }}
            >
              <Icon.PanelLeft />
              <span>Open the full menu</span>
            </button>
          </section>
        </>
      )}
    </>
  );
}
