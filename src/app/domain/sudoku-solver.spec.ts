import {
  analyzeSudokuGrid,
  createSudokuVariant,
  EMPTY_CELL,
  type SudokuGrid,
  type SudokuVariant,
} from "./sudoku";
import {
  createModularBacktrackingSolver,
  modularBacktrackingSolver,
  modularBacktrackingSolvers,
  rowMajorPriorityStrategy,
} from "./modular-backtracking-solver";
import {
  backtrackingSolutionCounter,
  backtrackingSolver,
  countSudokuSolutions,
  solveSudoku,
  sudokuSolutionCounters,
  sudokuSolvers,
} from "./sudoku-solver";

describe("backtracking Sudoku solver", () => {
  const variants = [
    { size: 6, regionRows: 2, regionColumns: 3 },
    { size: 9, regionRows: 3, regionColumns: 3 },
    { size: 12, regionRows: 3, regionColumns: 4 },
  ] as const;

  it("is registered under its stable strategy identifier", () => {
    expect(sudokuSolvers.backtracking).toBe(backtrackingSolver);
    expect(sudokuSolutionCounters.backtracking).toBe(
      backtrackingSolutionCounter,
    );
  });

  it.each(variants)(
    "solves a nearly complete $size×$size puzzle",
    ({ size, regionRows, regionColumns }) => {
      const variant = makeVariant(size, regionRows, regionColumns);
      const expected = makeSolvedCells(variant);
      const cells = expected.map((row) => [...row]);
      cells[size - 1]![size - 1] = EMPTY_CELL;
      const puzzle = makeGrid(variant, cells);

      expect(backtrackingSolver.solve(puzzle)).toMatchObject({
        kind: "solved",
        solution: { variant, cells: expected },
        stats: { searchNodes: 2 },
      });
      expect(puzzle.cells).toEqual(cells);
    },
  );

  it("counts a one-blank puzzle as unique and returns its solution", () => {
    const variant = makeVariant(6, 2, 3);
    const cells = makeSolvedCells(variant);
    cells[5]![5] = EMPTY_CELL;

    expect(
      backtrackingSolutionCounter.countSolutions(makeGrid(variant, cells)),
    ).toMatchObject({
      kind: "counted",
      count: 1,
      limit: 2,
      limitReached: false,
      status: "unique",
      firstSolution: { variant, cells: makeSolvedCells(variant) },
    });
  });

  it("stops counting once the limit proves a puzzle has multiple solutions", () => {
    const variant = makeVariant(4, 2, 2);
    const puzzle = makeGrid(variant, makeEmptyCells(variant));
    const result = backtrackingSolutionCounter.countSolutions(puzzle, 2);

    expect(result).toMatchObject({
      kind: "counted",
      count: 2,
      limit: 2,
      limitReached: true,
      status: "multiple",
    });
    if (result.kind === "counted" && result.firstSolution) {
      expect(analyzeSudokuGrid(result.firstSolution)).toMatchObject({
        ok: true,
        complete: true,
        conflicts: [],
      });
    }
  });

  it("does not claim uniqueness when a limit of one is reached", () => {
    const variant = makeVariant(4, 2, 2);
    expect(
      backtrackingSolutionCounter.countSolutions(
        makeGrid(variant, makeEmptyCells(variant)),
        1,
      ),
    ).toMatchObject({
      kind: "counted",
      count: 1,
      limit: 1,
      limitReached: true,
      status: "at-least-one",
    });
  });

  it("distinguishes a well-formed unsolvable puzzle from conflicting givens", () => {
    const variant = makeVariant(4, 2, 2);
    const unsolvable = makeEmptyCells(variant);
    unsolvable[0]![0] = 3;
    unsolvable[0]![1] = 2;
    unsolvable[1]![2] = 1;

    expect(analyzeSudokuGrid(makeGrid(variant, unsolvable))).toMatchObject({
      ok: true,
      conflicts: [],
    });
    expect(
      backtrackingSolver.solve(makeGrid(variant, unsolvable)),
    ).toMatchObject({
      kind: "unsolvable",
    });
    expect(
      backtrackingSolutionCounter.countSolutions(makeGrid(variant, unsolvable)),
    ).toMatchObject({
      kind: "counted",
      count: 0,
      status: "no-solution",
      firstSolution: null,
    });

    const conflicting = makeEmptyCells(variant);
    conflicting[0]![0] = 1;
    conflicting[0]![1] = 1;
    expect(
      backtrackingSolver.solve(makeGrid(variant, conflicting)),
    ).toMatchObject({
      kind: "conflicting-givens",
    });
  });

  it("returns malformed-grid errors and rejects invalid solution limits", () => {
    const variant = makeVariant(4, 2, 2);
    const malformed = makeGrid(variant, [[EMPTY_CELL]]);

    expect(backtrackingSolver.solve(malformed)).toMatchObject({
      kind: "invalid-input",
      errors: expect.arrayContaining([
        { kind: "invalid-grid-row-count", expected: 4, actual: 1 },
      ]),
    });
    expect(backtrackingSolutionCounter.countSolutions(malformed)).toMatchObject(
      {
        kind: "invalid-input",
      },
    );
    expect(
      backtrackingSolutionCounter.countSolutions(
        makeGrid(variant, makeEmptyCells(variant)),
        0,
      ),
    ).toEqual({ kind: "invalid-limit", limit: 0 });
  });

  it("dispatches solve and count calls to independently selected strategies", () => {
    const variant = makeVariant(4, 2, 2);
    const grid = makeGrid(variant, makeEmptyCells(variant));
    const solveStrategy = {
      id: "test-solver",
      solve: vi.fn(() => ({
        kind: "unsolvable" as const,
        stats: { searchNodes: 1, backtracks: 0 },
      })),
    };
    const countStrategy = {
      id: "test-counter",
      countSolutions: vi.fn(() => ({
        kind: "counted" as const,
        count: 0,
        limit: 2,
        limitReached: false,
        status: "no-solution" as const,
        firstSolution: null,
        stats: { searchNodes: 1, backtracks: 0 },
      })),
    };

    expect(solveSudoku(grid, solveStrategy).kind).toBe("unsolvable");
    expect(countSudokuSolutions(grid, countStrategy, 2).kind).toBe("counted");
    expect(solveStrategy.solve).toHaveBeenCalledWith(grid);
    expect(countStrategy.countSolutions).toHaveBeenCalledWith(grid, 2);
  });

  it("uses backtracking defaults when no strategy is provided", () => {
    const variant = makeVariant(4, 2, 2);
    const cells = makeSolvedCells(variant);
    cells[3]![3] = EMPTY_CELL;
    const puzzle = makeGrid(variant, cells);

    expect(solveSudoku(puzzle).kind).toBe("solved");
    expect(countSudokuSolutions(puzzle)).toMatchObject({
      kind: "counted",
      status: "unique",
    });
  });

  it("composes modular solver variants from priority and optional deduction strategies", () => {
    const variant = makeVariant(4, 2, 2);
    const configured = createModularBacktrackingSolver({
      id: "test-modular-solver",
      priority: rowMajorPriorityStrategy,
      deductions: [],
    });

    expect(modularBacktrackingSolvers.modularBacktracking).toBe(
      modularBacktrackingSolver,
    );
    expect(configured.id).toBe("test-modular-solver");
    expect(
      rowMajorPriorityStrategy.selectCell([
        {
          position: { row: 1, column: 2 },
          candidates: [2, 4],
        },
      ]),
    ).toEqual({
      position: { row: 1, column: 2 },
      candidates: [2, 4],
    });
    expect(rowMajorPriorityStrategy.selectCell([])).toBeNull();
    expect(() =>
      configured.solve(makeGrid(variant, makeEmptyCells(variant))),
    ).toThrow(
      'Solver implementation pending for strategy "test-modular-solver".',
    );
  });

  it("solves a puzzle with the pending modular backtracking implementation", () => {
    const variant = makeVariant(4, 2, 2);
    const cells = makeSolvedCells(variant);
    cells[3]![3] = EMPTY_CELL;
    const result = modularBacktrackingSolver.solve(makeGrid(variant, cells));

    expect(result.kind).toBe("solved");
  });
});

/**
 * Creates a validated test variant.
 *
 * @param size Number of rows and columns.
 * @param regionRows Number of rows per region.
 * @param regionColumns Number of columns per region.
 * @returns The valid variant used by a solver test.
 */
function makeVariant(
  size: number,
  regionRows: number,
  regionColumns: number,
): SudokuVariant {
  const result = createSudokuVariant(size, regionRows, regionColumns);
  if (!result.ok) {
    throw new Error(`Invalid test variant: ${result.error.kind}`);
  }
  return result.variant;
}

/**
 * Creates a two-dimensional empty test grid for a variant.
 *
 * @param variant Board dimensions.
 * @returns A mutable grid with every cell empty.
 */
function makeEmptyCells(variant: SudokuVariant): number[][] {
  return Array.from({ length: variant.size }, () =>
    Array<number>(variant.size).fill(EMPTY_CELL),
  );
}

/**
 * Pairs a variant with test cell values.
 *
 * @param variant Board dimensions.
 * @param cells Two-dimensional row-major values.
 * @returns The grid passed to a solver.
 */
function makeGrid(
  variant: SudokuVariant,
  cells: readonly (readonly number[])[],
): SudokuGrid {
  return { variant, cells };
}

/**
 * Produces a complete valid pattern for rectangular-region Sudoku tests.
 *
 * @param variant Board and region dimensions.
 * @returns A completed grid with each row, column, and region containing 1..N.
 */
function makeSolvedCells(variant: SudokuVariant): number[][] {
  const { size, regionRows, regionColumns } = variant;
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, column) => {
      return (
        ((regionColumns * (row % regionRows) +
          Math.floor(row / regionRows) +
          column) %
          size) +
        1
      );
    }),
  );
}
