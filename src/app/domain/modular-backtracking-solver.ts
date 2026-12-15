import type { SudokuGrid, SudokuPosition } from "./sudoku";
import type { SudokuSolver, SudokuSolveResult } from "./sudoku-solver";

/** Candidate values available for one unresolved cell during search. */
export interface SudokuCellCandidates {
  readonly position: SudokuPosition;
  readonly candidates: readonly number[];
}

/**
 * Selects which unresolved cell should be branched on next.
 *
 * A strategy may prioritize the cell with the fewest candidates, the most
 * peers, or another heuristic. It receives all unresolved cells in row-major
 * order. Return `null` only when there are no unresolved cells.
 */
export interface SudokuBacktrackingPriorityStrategy {
  /** Stable identifier suitable for selecting and reporting this heuristic. */
  readonly id: string;

  /**
   * Selects the next search cell from the current candidate sets.
   *
   * @param unresolved Candidate options for all empty cells.
   * @returns The selected cell, or `null` when the board is complete.
   */
  selectCell(
    unresolved: readonly SudokuCellCandidates[],
  ): SudokuCellCandidates | null;
}

/** A value that a deduction strategy can prove must occupy a cell. */
export interface SudokuForcedMove {
  readonly position: SudokuPosition;
  readonly value: number;
  /** Short strategy-specific explanation, such as `naked-single`. */
  readonly reason: string;
}

/**
 * Finds placements that can be proven without making a guess.
 *
 * Examples include a cell with one candidate (naked single) or a value that
 * has only one possible cell in a row, column, or region (hidden single).
 * Strategies return deductions; the solver applies them and checks that they
 * are consistent with one another.
 */
export interface SudokuDeductionStrategy {
  /** Stable identifier suitable for selecting and reporting this technique. */
  readonly id: string;

  /**
   * Returns all currently forced placements found by this technique.
   *
   * @param grid Current board state, which must not be mutated.
   * @returns Proven placements, or an empty array when none are available.
   */
  findForcedMoves(grid: SudokuGrid): readonly SudokuForcedMove[];
}

/** Configuration for one instance of the modular backtracking solver family. */
export interface ModularBacktrackingOptions {
  /** Stable identifier for this configured solver instance. */
  readonly id: string;
  /** Heuristic that chooses a cell when the solver needs to guess. */
  readonly priority: SudokuBacktrackingPriorityStrategy;
  /**
   * Optional deduction passes to run before guessing and after each placement.
   * An empty or omitted list disables logical filling before backtracking.
   */
  readonly deductions?: readonly SudokuDeductionStrategy[];
}

/**
 * Creates a solver configured with replaceable branching and deduction steps.
 *
 * This is the extension point for a family of solver variants: callers may
 * combine different cell-priority heuristics with zero or more forced-move
 * strategies. The search implementation is intentionally pending so it can
 * be implemented and experimented with separately.
 *
 * @param options Strategy identifier and replaceable solver components.
 * @returns A solver strategy whose `solve` method is currently a stub.
 */
export function createModularBacktrackingSolver(
  options: ModularBacktrackingOptions,
): SudokuSolver {
  return {
    id: options.id,
    solve(_grid: SudokuGrid): SudokuSolveResult {
      throw new Error(
        `Solver implementation pending for strategy "${options.id}".`,
      );
    },
  };
}

/** Selects the first unresolved cell, providing a simple prioritizer example. */
export const rowMajorPriorityStrategy: SudokuBacktrackingPriorityStrategy = {
  id: "row-major",
  selectCell(unresolved) {
    return unresolved[0] ?? null;
  },
};

/**
 * First registered entry in the modular solver family.
 *
 * Replace the priority and optional deduction strategies when composing other
 * variants. Its solve method remains intentionally unimplemented.
 */
export const modularBacktrackingSolver = createModularBacktrackingSolver({
  id: "modular-backtracking",
  priority: rowMajorPriorityStrategy,
});

/** Initial solver entry in the modular backtracking family. */
export const modularBacktrackingSolvers = {
  modularBacktracking: modularBacktrackingSolver,
} as const;

/** Identifier for a modular backtracking solver entry. */
export type ModularBacktrackingSolverId =
  keyof typeof modularBacktrackingSolvers;
