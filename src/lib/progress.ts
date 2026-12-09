export function goalPercent(completed: number, target: number) {
  if (target <= 0 || completed <= 0) return 0;
  if (completed >= target) return 100;
  return Math.min(99, Math.round((completed / target) * 100));
}
