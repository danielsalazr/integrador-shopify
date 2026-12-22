import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  Candidate,
  hasAllReferences,
  offerDeadline,
  selectCandidate,
} from "../src/modules/dispatch/dispatch.policy";

describe("Candidaturas y rotación", () => {
  const candidate = (
    id: string,
    turn: number,
    position: number,
    refs = ["A", "B"],
  ): Candidate => ({
    id,
    active: true,
    purchasedReferences: refs,
    lastOfferTurn: turn,
    rotationPosition: position,
  });
  it("requiere todas las referencias, no solo una parte", () => {
    assert.equal(hasAllReferences(["A", "B"], ["A"]), false);
    assert.equal(hasAllReferences(["A", "A"], ["A"]), true);
    assert.equal(hasAllReferences([], ["A"]), false);
  });
  it("prioriza última oportunidad más antigua y rota los empates", () => {
    assert.equal(
      selectCandidate(["A"], [candidate("b", 8, 2), candidate("a", 4, 1)], [])
        ?.id,
      "a",
    );
    assert.equal(
      selectCandidate(["A"], [candidate("b", 0, 2), candidate("a", 0, 1)], [])
        ?.id,
      "a",
    );
  });
  it("excluye inactivos, no aptos y sellers ya intentados", () => {
    assert.equal(
      selectCandidate(
        ["A", "B"],
        [
          { ...candidate("a", 0, 1), active: false },
          candidate("b", 0, 2, ["A"]),
          candidate("c", 0, 3),
        ],
        ["c"],
      ),
      undefined,
    );
  });
  it("permite al único apto aunque ya haya recibido oportunidades de otros pedidos", () => {
    assert.equal(selectCandidate(["A"], [candidate("a", 99, 1)], [])?.id, "a");
  });
  it("limita la oportunidad por el plazo global", () => {
    const now = new Date("2026-11-05T10:00:00Z");
    assert.equal(
      offerDeadline(now, new Date("2026-11-05T12:00:00Z")).toISOString(),
      "2026-11-05T10:20:00.000Z",
    );
    assert.equal(
      offerDeadline(now, new Date("2026-11-05T10:04:00Z")).toISOString(),
      "2026-11-05T10:04:00.000Z",
    );
  });
});
