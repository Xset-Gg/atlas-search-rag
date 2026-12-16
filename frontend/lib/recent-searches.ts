const STORAGE_KEY = "atlas-search-history-v1";
const SEARCH_EVENT = "atlas:recent-searches";
const MAX_SEARCHES = 8;

export function readRecentSearches(): string[] {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) return [];
  const parsed: unknown = JSON.parse(saved);
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) {
    throw new Error("Recent search history has an invalid format.");
  }
  return parsed;
}

export function recordRecentSearch(query: string): void {
  const normalized = query.trim();
  if (!normalized) return;
  const searches = readRecentSearches().filter((item) => item.toLowerCase() !== normalized.toLowerCase());
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([normalized, ...searches].slice(0, MAX_SEARCHES)));
  window.dispatchEvent(new Event(SEARCH_EVENT));
}

export function recentSearchEventName(): string {
  return SEARCH_EVENT;
}
