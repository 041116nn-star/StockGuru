export interface WatchlistEntry {
  symbol: string;
  name?: string;
  addedAt: string;
  note?: string;
  buyPrice?: number;
  shares?: number;
}

const watchlist: WatchlistEntry[] = [];

export function getWatchlist(): WatchlistEntry[] {
  return watchlist;
}

export function addToWatchlist(
  symbol: string,
  opts?: { note?: string; name?: string; buyPrice?: number; shares?: number },
): WatchlistEntry {
  const upper = symbol.toUpperCase().trim();
  const existing = watchlist.find((e) => e.symbol === upper);
  if (existing) return existing;
  const entry: WatchlistEntry = {
    symbol: upper,
    addedAt: new Date().toISOString(),
    ...(opts?.note ? { note: opts.note } : {}),
    ...(opts?.name ? { name: opts.name } : {}),
    ...(opts?.buyPrice != null ? { buyPrice: opts.buyPrice } : {}),
    ...(opts?.shares != null ? { shares: opts.shares } : {}),
  };
  watchlist.unshift(entry);
  return entry;
}

export function updateWatchlistEntry(
  symbol: string,
  patch: Partial<Pick<WatchlistEntry, "name" | "buyPrice" | "shares">>,
): void {
  const entry = watchlist.find((e) => e.symbol === symbol.toUpperCase().trim());
  if (entry) Object.assign(entry, patch);
}

export function removeFromWatchlist(symbol: string): boolean {
  const upper = symbol.toUpperCase().trim();
  const idx = watchlist.findIndex((e) => e.symbol === upper);
  if (idx === -1) return false;
  watchlist.splice(idx, 1);
  return true;
}

export function isInWatchlist(symbol: string): boolean {
  return watchlist.some((e) => e.symbol === symbol.toUpperCase().trim());
}
