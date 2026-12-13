import {
  analyzeSudokuGrid,
  createSudokuVariant,
  EMPTY_CELL,
  getSudokuCandidates,
  type SudokuGrid,
  type SudokuVariant,
} from "./sudoku";

describe("Sudoku domain rules", () => {
  const variants = [
    { size: 6, regionRows: 2, regionColumns: 3 },
    { size: 9, regionRows: 3, regionColumns: 3 },
    { size: 12, regionRows: 3, regionColumns: 4 },
  ] as const;

  it.each(variants)(
    "validates a complete $size×$size grid with $regionRows×$regionColumns regions",
    (config) => {
      const variant = makeVariant(
        config.size,
        config.regionRows,
        config.regionColumns,
      );
      const analysis = analyzeSudokuGrid(
        makeGrid(variant, makeSolvedCells(variant)),
      );

      expect(analysis).toEqual({ ok: true, complete: true, conflicts: [] });
    },
  );

  it("creates only variants with a positive size and regions whose area equals the size", () => {
    expect(createSudokuVariant(6, 2, 3)).toEqual({
      ok: true,
      variant: { size: 6, regionRows: 2, regionColumns: 3 },
    });
    expect(createSudokuVariant(0, 0, 0)).toEqual({
      ok: false,
      error: { kind: "invalid-size" },
    });
    expect(createSudokuVariant(6, 1.5, 4)).toEqual({
      ok: false,
      error: { kind: "invalid-region-dimensions" },
    });
    expect(createSudokuVariant(6, 2, 2)).toEqual({
      ok: false,
      error: { kind: "region-area-mismatch" },
    });
    expect(createSudokuVariant(4_294_967_296, 65_536, 65_536)).toEqual({
      ok: false,
      error: { kind: "grid-size-too-large" },
    });
  });

  it("reports malformed grids before checking their Sudoku conflicts", () => {
    const variant = makeVariant(6, 2, 3);

    expect(analyzeSudokuGrid(makeGrid(variant, [[EMPTY_CELL]]))).toEqual({
      ok: false,
      errors: [
        {
          kind: "invalid-grid-row-count",
          expected: 6,
          actual: 1,
        },
        {
          kind: "invalid-grid-row-length",
          row: 0,
          expected: 6,
          actual: 1,
        },
      ],
    });

    const invalidCells = makeEmptyCells(variant);
    invalidCells[0]![0] = 1.5;
    invalidCells[0]![1] = 7;
    expect(analyzeSudokuGrid(makeGrid(variant, invalidCells))).toEqual({
      ok: false,
      errors: [
        {
          kind: "invalid-cell-value",
          position: { row: 0, column: 0 },
          value: 1.5,
        },
        {
          kind: "invalid-cell-value",
          position: { row: 0, column: 1 },
          value: 7,
        },
      ],
    });

    expect(
      analyzeSudokuGrid({
        variant: { size: 6, regionRows: 2, regionColumns: 2 },
        cells: makeEmptyCells(variant),
      }),
    ).toEqual({
      ok: false,
      errors: [
        {
          kind: "invalid-variant",
          reason: { kind: "region-area-mismatch" },
        },
      ],
    });
  });

  it("rejects rows that do not match the configured board width", () => {
    const variant = makeVariant(6, 2, 3);
    const cells = makeEmptyCells(variant);
    cells[2] = cells[2]!.slice(0, 5);

    expect(analyzeSudokuGrid(makeGrid(variant, cells))).toEqual({
      ok: false,
      errors: [
        {
          kind: "invalid-grid-row-length",
          row: 2,
          expected: 6,
          actual: 5,
        },
      ],
    });
  });

  it("finds row, column, and non-square region conflicts independently", () => {
    const variant = makeVariant(6, 2, 3);
    const cells = makeEmptyCells(variant);
    cells[0]![0] = 1;
    cells[0]![1] = 1;
    cells[1]![0] = 2;
    cells[3]![0] = 2;
    cells[0]![2] = 3;
    cells[1]![1] = 3;

    const analysis = analyzeSudokuGrid(makeGrid(variant, cells));
    expect(analysis.ok).toBe(true);
    if (!analysis.ok) {
      return;
    }

    expect(analysis.conflicts).toEqual(
      expect.arrayContaining([
        {
          unit: "row",
          unitIndex: 0,
          value: 1,
          cellPositions: [
            { row: 0, column: 0 },
            { row: 0, column: 1 },
          ],
        },
        {
          unit: "column",
          unitIndex: 0,
          value: 2,
          cellPositions: [
            { row: 1, column: 0 },
            { row: 3, column: 0 },
          ],
        },
        {
          unit: "region",
          unitIndex: 0,
          value: 3,
          cellPositions: [
            { row: 0, column: 2 },
            { row: 1, column: 1 },
          ],
        },
      ]),
    );
  });

  it("uses the configured 3×4 regions for 12×12 conflict detection", () => {
    const variant = makeVariant(12, 3, 4);
    const cells = makeEmptyCells(variant);
    cells[0]![0] = 10;
    cells[2]![3] = 10;

    const analysis = analyzeSudokuGrid(makeGrid(variant, cells));
    expect(analysis.ok).toBe(true);
    if (!analysis.ok) {
      return;
    }

    expect(analysis.conflicts).toEqual([
      {
        unit: "region",
        unitIndex: 0,
        value: 10,
        cellPositions: [
          { row: 0, column: 0 },
          { row: 2, column: 3 },
        ],
      },
    ]);
  });

  it("returns candidates excluding values already used in the row, column, and region", () => {
    const variant = makeVariant(6, 2, 3);
    const cells = makeEmptyCells(variant);
    cells[0]![1] = 1;
    cells[1]![0] = 2;
    cells[1]![2] = 3;

    expect(
      getSudokuCandidates(makeGrid(variant, cells), { row: 0, column: 0 }),
    ).toEqual({
      ok: true,
      candidates: [4, 5, 6],
    });
  });

  it("supports candidate values above nine", () => {
    const variant = makeVariant(12, 3, 4);
    const cells = makeEmptyCells(variant);
    for (let value = 1; value <= 9; value += 1) {
      cells[0]![value] = value;
    }
    cells[1]![0] = 10;
    cells[2]![3] = 11;

    expect(
      getSudokuCandidates(makeGrid(variant, cells), { row: 0, column: 0 }),
    ).toEqual({
      ok: true,
      candidates: [12],
    });
  });

  it("reports candidate requests for occupied or out-of-range positions", () => {
    const variant = makeVariant(6, 2, 3);
    const cells = makeEmptyCells(variant);
    cells[0]![0] = 1;
    const grid = makeGrid(variant, cells);

    expect(getSudokuCandidates(grid, { row: 0, column: 0 })).toEqual({
      ok: false,
      error: {
        kind: "cell-not-empty",
        position: { row: 0, column: 0 },
      },
    });
    expect(getSudokuCandidates(grid, { row: 6, column: 0 })).toEqual({
      ok: false,
      error: {
        kind: "invalid-cell-position",
        position: { row: 6, column: 0 },
      },
    });
  });

  it("reports incomplete grids without treating empty cells as conflicts", () => {
    const variant = makeVariant(12, 3, 4);
    const analysis = analyzeSudokuGrid(
      makeGrid(variant, makeEmptyCells(variant)),
    );

    expect(analysis).toEqual({ ok: true, complete: false, conflicts: [] });
  });
});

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

function makeEmptyCells(variant: SudokuVariant): number[][] {
  return Array.from({ length: variant.size }, () =>
    Array<number>(variant.size).fill(EMPTY_CELL),
  );
}

function makeGrid(
  variant: SudokuVariant,
  cells: readonly (readonly number[])[],
): SudokuGrid {
  return { variant, cells };
}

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
