import { getString } from "../../utils/locale";

export function profileLabel(id: string, args: Record<string, string | number> = {}) {
  return getString(`author-profile-${id}` as any, { args });
}

export function cacheLabel(expires?: number) {
  return expires && Number.isFinite(expires) && expires > Date.now()
    ? profileLabel("cache-until", { date: new Date(expires).toLocaleDateString() })
    : profileLabel("cache");
}
