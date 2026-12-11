import journal from "@/data/trading-journal.json";

export type Roadmap = typeof journal.roadmap;
export type Phase = Roadmap["phases"][number];

export type PlannedStep = {
  step: number;
  phase: Phase;
  lot: number;
  orders: number;
  profit: number;
  balanceBefore: number;
  balanceAfter: number;
};

// Phase is picked by equity, so a drawdown below a threshold steps back down.
// The last phase has no upper bound (until: null).
export function phaseFor(roadmap: Roadmap, equity: number): Phase {
  return (
    roadmap.phases.find((phase) => phase.until == null || equity < phase.until) ??
    roadmap.phases[roadmap.phases.length - 1]
  );
}

export function lotFor(phase: Phase, equity: number) {
  const { type, value } = phase.rule;
  let lot: number;
  if (type === "fixed") lot = value;
  // Ratio sizing rounds up (aggressive); margin-bound sizing rounds down
  else if (type === "factor") lot = Math.ceil(equity * value * 100) / 100;
  else lot = Math.floor((equity / value) * 100) / 100;
  return Math.min(lot, phase.maxLot);
}

export function ordersFor(phase: Phase, lot: number) {
  return Math.max(1, Math.ceil(lot / phase.maxLotPerOrder - 1e-9));
}

// Net profit of one winning trade at the target, after commission
export function winProfit(roadmap: Roadmap, phase: Phase, lot: number) {
  return lot * (roadmap.pipValuePerLot * roadmap.targetPips - phase.commissionPerLot);
}

export function lossAmount(roadmap: Roadmap, phase: Phase, lot: number) {
  return lot * (roadmap.pipValuePerLot * roadmap.slPips + phase.commissionPerLot);
}

// Goals are balance targets; the last one ends the plan
export function finalGoal(roadmap: Roadmap) {
  return roadmap.goals[roadmap.goals.length - 1].equity;
}

// Best-case path: every trade wins at the target pips. Ends with the first
// trade whose balance reaches the final goal.
export function plannedPath(
  roadmap: Roadmap,
  startBalance = roadmap.startBalance
): PlannedStep[] {
  const steps: PlannedStep[] = [];
  const target = finalGoal(roadmap);
  let balance = startBalance;
  while (steps.length < 200) {
    const phase = phaseFor(roadmap, balance);
    const lot = lotFor(phase, balance);
    const profit = winProfit(roadmap, phase, lot);
    steps.push({
      step: steps.length + 1,
      phase,
      lot,
      orders: ordersFor(phase, lot),
      profit,
      balanceBefore: balance,
      balanceAfter: balance + profit,
    });
    balance += profit;
    if (balance >= target) break;
  }
  return steps;
}

// First planned step whose balance reaches each goal
export function goalSteps(roadmap: Roadmap, plan: PlannedStep[]) {
  return roadmap.goals.map((goal) => ({
    goal,
    step: plan.find((step) => step.balanceAfter >= goal.equity),
  }));
}

export type ActualTrade = { pnl: number; balanceAfter: number };

// Plan that re-bases on reality: each completed step is planned from the
// actual balance before that trade, and the steps after the last real trade
// are recalculated from the current balance. So when a real trade differs
// from its plan, every following step adjusts instead of staying on the
// original best-case line.
export function rebasedPath(
  roadmap: Roadmap,
  trades: ActualTrade[],
  // Current balance, when it differs from the last trade's balanceAfter
  // (e.g. a deposit made after that trade)
  currentBalance?: number
): PlannedStep[] {
  const done = trades.map((trade, index) => {
    const balance = trade.balanceAfter - trade.pnl;
    const phase = phaseFor(roadmap, balance);
    const lot = lotFor(phase, balance);
    const profit = winProfit(roadmap, phase, lot);
    return {
      step: index + 1,
      phase,
      lot,
      orders: ordersFor(phase, lot),
      profit,
      balanceBefore: balance,
      balanceAfter: balance + profit,
    };
  });
  const last = trades[trades.length - 1];
  const rest = plannedPath(
    roadmap,
    currentBalance ?? (last ? last.balanceAfter : roadmap.startBalance)
  );
  return [
    ...done,
    ...rest.map((step, index) => ({ ...step, step: done.length + index + 1 })),
  ];
}
