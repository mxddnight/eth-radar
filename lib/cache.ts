import type { SourceMeta } from "./types";

type CacheBox<T> = { at: number; value: T };
const cache = new Map<string, CacheBox<unknown>>();

export function cached<T>(key: string, ttlMs: number): T | null {
  const hit = cache.get(key) as CacheBox<T> | undefined;
  if (!hit) return null;
  if (Date.now() - hit.at > ttlMs) return null;
  return hit.value;
}

export function store<T>(key: string, value: T): T {
  cache.set(key, { at: Date.now(), value });
  return value;
}

export function stale<T>(key: string): T | null {
  const hit = cache.get(key) as CacheBox<T> | undefined;
  return hit ? hit.value : null;
}

export function clearCache(): void {
  cache.clear();
}

export function live(label: string, detail?: string): SourceMeta {
  return { state: "live", label, detail };
}

export function cachedMeta(label: string, detail?: string): SourceMeta {
  return { state: "cached", label, detail };
}

export function parseJson<T>(text: string): T {
  return JSON.parse(text) as T;
}
