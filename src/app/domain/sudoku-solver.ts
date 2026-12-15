import {
  analyzeSudokuGrid,
  EMPTY_CELL,
  type SudokuConflict,
  type SudokuGrid,
  type SudokuGridInputError,
  type SudokuVariant,
} from "./sudoku";

/** Search work reported by a solver strategy. */
export interface SudokuSolverStats {
  /** Number of search states visited, including completed boards. */
  readonly searchNodes: number;
  /** Candidate placements that did not lead to another solution. */
  readonly backtracks: number;
}

/** Result of asking a strategy to find one solution. */
export type SudokuSolveResult =
  | {
      readonly kind: "invalid-input";
      readonly errors: readonly SudokuGridInputError[];
    }
  | {
      readonly kind: "conflicting-givens";
      readonly conflicts: readonly SudokuConflict[];
    }
  | {
      readonly kind: "unsolvable";
      readonly stats: SudokuSolverStats;
    }
  | {
      readonly kind: "solved";
      readonly solution: SudokuGrid;
      readonly stats: SudokuSolverStats;
    };

/** Possible conclusions when counting solutions up to a configured limit. */
export type SudokuSolutionCountStatus =
  "no-solution" | "unique" | "multiple" | "at-least-one";

/** Result of counting solutions without searching beyond the requested limit. */
export type SudokuSolutionCountResult =
  | {
      readonly kind: "invalid-input";
      readonly errors: readonly SudokuGridInputError[];
    }
  | {
      readonly kind: "conflicting-givens";
      readonly conflicts: readonly SudokuConflict[];
    }
  | {
      readonly kind: "invalid-limit";
      readonly limit: number;
    }
  | {
      readonly kind: "counted";
      /** Number found, capped at `limit`. */
      readonly count: number;
      readonly limit: number;
      /** True if search stopped because the limit was reached. */
      readonly limitReached: boolean;
      readonly status: SudokuSolutionCountStatus;
      /** First solution found, or `null` when the puzzle has none. */
      readonly firstSolution: SudokuGrid | null;
      readonly stats: SudokuSolverStats;
    };

/** A selectable strategy for finding one solution without mutating its input. */
export interface SudokuSolver {
  /** Stable identifier suitable for selecting and reporting this algorithm. */
  readonly id: string;

  /**
   * Finds any solution for a well-formed puzzle with non-conflicting givens.
   *
   * @param grid Puzzle to solve.
   * @returns One solution, an explicit unsolvable result, or an input error.
   */
  solve(grid: SudokuGrid): SudokuSolveResult;
}

/**
 * A selectable strategy for counting solutions without mutating its input.
 *
 * Counting is bounded by `limit`; a result with `limitReached: true` does not
 * imply that the exact total number of solutions is known.
 */
export interface SudokuSolutionCounter {
  /** Stable identifier suitable for selecting and reporting this algorithm. */
  readonly id: string;

  /**
   * Counts solutions up to a limit, defaulting to two for uniqueness checks.
   *
   * @param grid Puzzle to analyze.
   * @param limit Maximum number of solutions to find before stopping.
   * @returns A capped count and whether the search reached its limit.
   */
  countSolutions(grid: SudokuGrid, limit?: number): SudokuSolutionCountResult;
}

/**
 * Finds one solution using recursive backtracking, row-major cell order, and
 * ascending candidate values.
 */
export const backtrackingSolver: SudokuSolver = {
  id: "backtracking",

  solve(grid) {
    const validation = validatePuzzle(grid);
    if (validation.kind !== "ready") {
      return validation;
    }

    const search = searchSolutions(grid, 1);
    const stats = toStats(search);
    const solution = search.solutions[0];
    if (!solution) {
      return { kind: "unsolvable", stats };
    }

    return {
      kind: "solved",
      solution: { variant: grid.variant, cells: solution },
      stats,
    };
  },
};

/**
 * Counts solutions with the backtracking search, stopping at the requested
 * limit. This strategy is selectable independently from the one-solution
 * solver.
 */
export const backtrackingSolutionCounter: SudokuSolutionCounter = {
  id: "backtracking",

  countSolutions(grid, limit = 2) {
    if (!Number.isSafeInteger(limit) || limit < 1) {
      return { kind: "invalid-limit", limit };
    }

    const validation = validatePuzzle(grid);
    if (validation.kind !== "ready") {
      return validation;
    }

    const search = searchSolutions(grid, limit);
    const count = search.solutions.length;
    const limitReached = count === limit;
    let status: SudokuSolutionCountStatus;

    if (count === 0) {
      status = "no-solution";
    } else if (count > 1) {
      status = "multiple";
    } else if (limit === 1) {
      status = "at-least-one";
    } else {
      status = "unique";
    }

    const firstSolution = search.solutions[0];
    return {
      kind: "counted",
      count,
      limit,
      limitReached,
      status,
      firstSolution: firstSolution
        ? { variant: grid.variant, cells: firstSolution }
        : null,
      stats: toStats(search),
    };
  },
};

/** Available one-solution algorithms, keyed by their stable identifier. */
export const sudokuSolvers = {
  backtracking: backtrackingSolver,
} as const satisfies Readonly<Record<string, SudokuSolver>>;

/** Identifier of a one-solution algorithm currently in the registry. */
export type SudokuSolverId = keyof typeof sudokuSolvers;

/** Available solution-counting algorithms, keyed independently from solvers. */
export const sudokuSolutionCounters = {
  backtracking: backtrackingSolutionCounter,
} as const satisfies Readonly<Record<string, SudokuSolutionCounter>>;

/** Identifier of a solution counter currently in the registry. */
export type SudokuSolutionCounterId = keyof typeof sudokuSolutionCounters;

/**
 * Runs a one-solution strategy, defaulting to deterministic backtracking.
 *
 * Pass any implementation of `SudokuSolver` to select a different algorithm;
 * the input grid is not mutated.
 *
 * @param grid Puzzle to solve.
 * @param solver Selected one-solution algorithm.
 * @returns The selected strategy's structured solve result.
 */
export function solveSudoku(
  grid: SudokuGrid,
  solver: SudokuSolver = backtrackingSolver,
): SudokuSolveResult {
  return solver.solve(grid);
}

/**
 * Runs a solution counter independently from the one-solution solver.
 *
 * The default counter stops after two solutions, enough to determine
 * uniqueness.
 *
 * @param grid Puzzle to count solutions for.
 * @param counter Selected solution-counting algorithm.
 * @param limit Maximum solutions to search for.
 * @returns The selected counter's structured result.
 */
export function countSudokuSolutions(
  grid: SudokuGrid,
  counter: SudokuSolutionCounter = backtrackingSolutionCounter,
  limit = 2,
): SudokuSolutionCountResult {
  return counter.countSolutions(grid, limit);
}

type ValidationResult =
  | { readonly kind: "ready" }
  | Extract<
      SudokuSolveResult,
      { kind: "invalid-input" | "conflicting-givens" }
    >;

interface SearchResult {
  readonly solutions: number[][][];
  readonly searchNodes: number;
  readonly backtracks: number;
}

/**
 * Rejects malformed grids and duplicate givens before recursive search.
 *
 * @param grid Candidate puzzle.
 * @returns Ready to search, or a structured input/conflict result.
 */
function validatePuzzle(grid: SudokuGrid): ValidationResult {
  const analysis = analyzeSudokuGrid(grid);
  if (!analysis.ok) {
    return { kind: "invalid-input", errors: analysis.errors };
  }
  if (analysis.conflicts.length > 0) {
    return { kind: "conflicting-givens", conflicts: analysis.conflicts };
  }
  return { kind: "ready" };
}

/**
 * Searches a mutable copy of a puzzle and stops when the solution limit is met.
 *
 * The first empty cell in row-major order is selected on each recursive call,
 * and candidates are tried in ascending order to keep results deterministic.
 *
 * @param grid Valid puzzle whose givens must remain unchanged.
 * @param limit Maximum solutions to retain and find.
 * @returns Found solution boards and search work counters.
 */
function searchSolutions(grid: SudokuGrid, limit: number): SearchResult {
  const cells = grid.cells.map((row) => [...row]);
  const solutions: number[][][] = [];
  let searchNodes = 0;
  let backtracks = 0;
  const { size } = grid.variant;

  function search(): boolean {
    searchNodes += 1;
    let emptyPosition: { row: number; column: number } | undefined;

    for (let row = 0; row < size && !emptyPosition; row += 1) {
      for (let column = 0; column < size; column += 1) {
        if (cells[row]![column] === EMPTY_CELL) {
          emptyPosition = { row, column };
          break;
        }
      }
    }

    if (!emptyPosition) {
      solutions.push(cells.map((row) => [...row]));
      return solutions.length >= limit;
    }

    const candidates = getCandidates(cells, grid.variant, emptyPosition);
    for (const candidate of candidates) {
      cells[emptyPosition.row]![emptyPosition.column] = candidate;
      const solutionsBeforeBranch = solutions.length;
      const limitReached = search();
      cells[emptyPosition.row]![emptyPosition.column] = EMPTY_CELL;

      if (limitReached) {
        return true;
      }

      if (solutions.length === solutionsBeforeBranch) {
        backtracks += 1;
      }
    }

    return false;
  }

  search();
  return { solutions, searchNodes, backtracks };
}

/**
 * Calculates legal values for a search position without revalidating the grid.
 *
 * @param cells Mutable search board.
 * @param variant Board and region dimensions.
 * @param position Empty cell being explored.
 * @returns Available values in ascending numeric order.
 */
function getCandidates(
  cells: number[][],
  variant: SudokuVariant,
  position: { readonly row: number; readonly column: number },
): number[] {
  const { size, regionRows, regionColumns } = variant;
  const usedValues = new Set<number>();

  for (let index = 0; index < size; index += 1) {
    usedValues.add(cells[position.row]![index]!);
    usedValues.add(cells[index]![position.column]!);
  }

  const regionRowStart = Math.floor(position.row / regionRows) * regionRows;
  const regionColumnStart =
    Math.floor(position.column / regionColumns) * regionColumns;
  for (let rowOffset = 0; rowOffset < regionRows; rowOffset += 1) {
    for (
      let columnOffset = 0;
      columnOffset < regionColumns;
      columnOffset += 1
    ) {
      usedValues.add(
        cells[regionRowStart + rowOffset]![regionColumnStart + columnOffset]!,
      );
    }
  }

  return Array.from({ length: size }, (_, index) => index + 1).filter(
    (value) => !usedValues.has(value),
  );
}

/**
 * Extracts counters from the internal search result.
 *
 * @param result Internal recursive-search outcome.
 * @returns Public work-counter object.
 */
function toStats(result: SearchResult): SudokuSolverStats {
  return {
    searchNodes: result.searchNodes,
    backtracks: result.backtracks,
  };
}
