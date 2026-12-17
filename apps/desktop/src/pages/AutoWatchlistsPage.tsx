import { AutoWatchlists } from "../watchlists/AutoWatchlists";

/**
 * Route entry for auto watchlists. Wire `#/auto-watchlists` in App.tsx when
 * merging; the component takes the same optional `onOpenSymbol` callback as
 * the other pages.
 */
export function AutoWatchlistsPage({
  onOpenSymbol,
}: {
  onOpenSymbol?: (symbol: string) => void;
}) {
  return <AutoWatchlists onOpenSymbol={onOpenSymbol} />;
}
