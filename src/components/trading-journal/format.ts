import journal from "@/data/trading-journal.json";

export type Trade = (typeof journal.trades)[number];

export const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: journal.account.currency,
  signDisplay: "auto",
});

export function signedMoney(value: number) {
  return `${value > 0 ? "+" : ""}${money.format(value)}`;
}

export function pnlColor(value: number) {
  if (value > 0) return "text-emerald-600 dark:text-emerald-400";
  if (value < 0) return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

// Gold quotes to 2 decimals, JPY pairs to 3, others to 5
// "none" = strategy deliberately trades without this level (e.g. no SL/TP)
export function formatPrice(pair: string, value: number | string | null) {
  if (value == null) return "—";
  if (typeof value === "string") return value === "none" ? "None" : value;
  return value.toFixed(pair.startsWith("XAU") ? 2 : pair.endsWith("JPY") ? 3 : 5);
}

// Drawdown on a growth index (each trade's pnl as a % of the balance before
// it), so deposits/withdrawals between trades don't count as recovery or loss.
// `current` falls back toward 0 as the account recovers; `max` is the worst ever.
export function drawdown(trades: { no: number; pnl: number; balanceAfter: number }[]) {
  let index = 1;
  let peak = 1;
  let max = 0;
  for (const t of [...trades].sort((a, b) => a.no - b.no)) {
    const before = t.balanceAfter - t.pnl;
    index *= 1 + t.pnl / before;
    peak = Math.max(peak, index);
    max = Math.max(max, 1 - index / peak);
  }
  const round = (v: number) => Math.round(v * 1000) / 10;
  return { current: round(1 - index / peak), max: round(max) };
}
