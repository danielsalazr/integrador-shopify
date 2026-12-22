export const OFFER_DURATION_MS = 20 * 60_000;
export const SEARCH_DURATION_MS = 2 * 60 * 60_000;

export interface Candidate {
  id: string;
  active: boolean;
  purchasedReferences: string[];
  lastOfferTurn: number;
  rotationPosition: number;
}

export function hasAllReferences(
  required: string[],
  purchased: string[],
): boolean {
  const available = new Set(purchased);
  return (
    required.length > 0 &&
    required.every((reference) => available.has(reference))
  );
}

export function selectCandidate(
  required: string[],
  candidates: Candidate[],
  attempted: string[],
): Candidate | undefined {
  const tried = new Set(attempted);
  return candidates
    .filter(
      (candidate) =>
        candidate.active &&
        !tried.has(candidate.id) &&
        hasAllReferences(required, candidate.purchasedReferences),
    )
    .sort(
      (a, b) =>
        a.lastOfferTurn - b.lastOfferTurn ||
        a.rotationPosition - b.rotationPosition,
    )[0];
}

export function offerDeadline(now: Date, searchDeadline: Date): Date {
  return new Date(
    Math.min(now.getTime() + OFFER_DURATION_MS, searchDeadline.getTime()),
  );
}
