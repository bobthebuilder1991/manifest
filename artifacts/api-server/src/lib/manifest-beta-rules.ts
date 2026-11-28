export type BetaPolicy = {
  enabled: boolean;
  dailyCredits: number | null;
  globalDailyCredits: number | null;
};

export function betaPolicy(env: NodeJS.ProcessEnv = process.env): BetaPolicy {
  if (env.NODE_ENV !== "production") return { enabled: true, dailyCredits: null, globalDailyCredits: null };
  const parseLimit = (raw: string | undefined, max: number) => {
    if (!raw || !/^\d+$/.test(raw)) return null;
    const value = Number(raw);
    return value > 0 && value <= max ? value : null;
  };
  const dailyCredits = parseLimit(env.MANIFEST_BETA_DAILY_CREDITS,100);
  const globalDailyCredits = parseLimit(env.MANIFEST_BETA_GLOBAL_DAILY_CREDITS,10000);
  return {
    enabled: env.MANIFEST_BETA_BILLABLES_ENABLED === "true" && dailyCredits !== null && globalDailyCredits !== null,
    dailyCredits,
    globalDailyCredits,
  };
}

export function betaTesterAllowed(userId: string | null | undefined, allowlist: string | undefined) {
  if (!userId) return false;
  return (allowlist ?? "").split(/[\s,]+/).filter(Boolean).includes(userId.trim());
}
