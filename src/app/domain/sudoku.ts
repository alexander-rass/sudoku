/** The value stored in an empty cell in a Sudoku grid. */
export const EMPTY_CELL = 0;

/** Maximum length supported by a JavaScript array. */
const MAX_ARRAY_LENGTH = 0xffff_ffff;

/** A zero-based row and column within a Sudoku grid. */
export interface SudokuPosition {
  readonly row: number;
  readonly column: number;
}

/** Describes an N×N Sudoku board and its rectangular region dimensions. */
export interface SudokuVariant {
  /** Number of rows and columns, and the number of symbols in the puzzle. */
  readonly size: number;
  /** Number of rows in each region. */
  readonly regionRows: number;
  /** Number of columns in each region. */
  readonly regionColumns: number;
}

/** The reason a requested Sudoku variant could not be represented. */
export type SudokuVariantError =
  | { readonly kind: "invalid-size" }
  | { readonly kind: "invalid-region-dimensions" }
  | { readonly kind: "region-area-mismatch" }
  | { readonly kind: "grid-size-too-large" };

/** Result of creating a variant, with invalid configurations reported explicitly. */
export type SudokuVariantResult =
  | { readonly ok: true; readonly variant: SudokuVariant }
  | { readonly ok: false; readonly error: SudokuVariantError };

/** A two-dimensional grid; each inner array contains one row. */
export interface SudokuGrid {
  readonly variant: SudokuVariant;
  /** Values range from 1 to N; `EMPTY_CELL` represents an empty position. */
  readonly cells: readonly (readonly number[])[];
}

/** The type of Sudoku unit in which a duplicate value occurs. */
export type SudokuUnit = "row" | "column" | "region";

/** Describes one repeated non-empty value within a row, column, or region. */
export interface SudokuConflict {
  /** The row, column, or region containing the repeated value. */
  readonly unit: SudokuUnit;
  /** Zero-based row/column index or row-major region index. */
  readonly unitIndex: number;
  readonly value: number;
  /** All coordinates containing this value in the unit. */
  readonly cellPositions: readonly SudokuPosition[];
}

/** An error indicating that a grid or its variant is malformed. */
export type SudokuGridInputError =
  | { readonly kind: "invalid-grid" }
  | {
      readonly kind: "invalid-variant";
      readonly reason: SudokuVariantError;
    }
  | {
      readonly kind: "invalid-grid-row-count";
      readonly expected: number;
      readonly actual: number;
    }
  | {
      readonly kind: "invalid-grid-row";
      readonly row: number;
    }
  | {
      readonly kind: "invalid-grid-row-length";
      readonly row: number;
      readonly expected: number;
      readonly actual: number;
    }
  | {
      readonly kind: "invalid-cell-value";
      readonly position: SudokuPosition;
      readonly value: unknown;
    };

/**
 * Analysis result for a grid.
 *
 * `ok: true` means the input shape and cell values are valid; inspect
 * `conflicts` separately to determine whether the puzzle follows Sudoku rules.
 */
export type SudokuGridAnalysis =
  | {
      readonly ok: false;
      readonly errors: readonly SudokuGridInputError[];
    }
  | {
      readonly ok: true;
      readonly complete: boolean;
      readonly conflicts: readonly SudokuConflict[];
    };

/** Result of requesting legal values for an empty cell. */
export type SudokuCandidateResult =
  | {
      readonly ok: true;
      readonly candidates: readonly number[];
    }
  | {
      readonly ok: false;
      readonly error:
        | {
            readonly kind: "invalid-grid";
            readonly errors: readonly SudokuGridInputError[];
          }
        | {
            readonly kind: "invalid-cell-position";
            readonly position: SudokuPosition;
          }
        | {
            readonly kind: "cell-not-empty";
            readonly position: SudokuPosition;
          };
    };

/**
 * Creates a variant after checking that its dimensions define a valid board.
 *
 * Region dimensions are expressed as rows × columns and their product must
 * equal the board size. The size must also fit the limits used by JavaScript
 * arrays and safe integer arithmetic.
 *
 * @param size Number of rows, columns, and available values in the board.
 * @param regionRows Number of rows in each rectangular region.
 * @param regionColumns Number of columns in each rectangular region.
 * @returns The validated variant, or the first configuration error found.
 */
export function createSudokuVariant(
  size: number,
  regionRows: number,
  regionColumns: number,
): SudokuVariantResult {
  const variant = { size, regionRows, regionColumns };
  const error = validateVariant(variant);
  if (error) {
    return { ok: false, error };
  }

  return { ok: true, variant };
}

/**
 * Validates grid input and reports duplicate values in every Sudoku unit.
 *
 * Each inner array represents one row, and `EMPTY_CELL` marks blanks. A
 * successful result only means the variant and cell data are well-formed;
 * the returned `conflicts` may still be non-empty.
 *
 * @param grid Variant metadata and its two-dimensional cell values.
 * @returns Input errors, or completeness and all direct row/column/region conflicts.
 */
export function analyzeSudokuGrid(grid: SudokuGrid): SudokuGridAnalysis {
  const errors = validateGridInput(grid);
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const { variant, cells } = grid;
  const conflicts: SudokuConflict[] = [];

  for (let row = 0; row < variant.size; row += 1) {
    addUnitConflicts(
      "row",
      row,
      Array.from({ length: variant.size }, (_, column) => ({ row, column })),
      cells,
      conflicts,
    );
  }

  for (let column = 0; column < variant.size; column += 1) {
    addUnitConflicts(
      "column",
      column,
      Array.from({ length: variant.size }, (_, row) => ({ row, column })),
      cells,
      conflicts,
    );
  }

  const regionsPerRow = variant.size / variant.regionColumns;
  for (
    let rowStart = 0;
    rowStart < variant.size;
    rowStart += variant.regionRows
  ) {
    for (
      let columnStart = 0;
      columnStart < variant.size;
      columnStart += variant.regionColumns
    ) {
      const regionIndex =
        (rowStart / variant.regionRows) * regionsPerRow +
        columnStart / variant.regionColumns;
      addUnitConflicts(
        "region",
        regionIndex,
        getRegionPositions(variant, { row: rowStart, column: columnStart }),
        cells,
        conflicts,
      );
    }
  }

  return {
    ok: true,
    complete: cells.every((row) => row.every((value) => value !== EMPTY_CELL)),
    conflicts,
  };
}

/**
 * Returns values not already present in an empty cell's row, column, or region.
 *
 * This is a local candidate calculation, not a check that the whole puzzle is
 * solvable. The candidate list is ascending, and direct conflicts elsewhere
 * in a well-formed grid do not prevent the calculation.
 *
 * @param grid Variant metadata and two-dimensional cell values.
 * @param position Zero-based coordinates of the empty cell.
 * @returns Sorted candidates, or an error for malformed input or a non-empty
 *          target cell.
 */
export function getSudokuCandidates(
  grid: SudokuGrid,
  position: SudokuPosition,
): SudokuCandidateResult {
  const errors = validateGridInput(grid);
  if (errors.length > 0) {
    return { ok: false, error: { kind: "invalid-grid", errors } };
  }

  const { size, regionRows, regionColumns } = grid.variant;
  if (
    !Number.isInteger(position.row) ||
    position.row < 0 ||
    position.row >= size ||
    !Number.isInteger(position.column) ||
    position.column < 0 ||
    position.column >= size
  ) {
    return { ok: false, error: { kind: "invalid-cell-position", position } };
  }

  if (grid.cells[position.row]![position.column] !== EMPTY_CELL) {
    return { ok: false, error: { kind: "cell-not-empty", position } };
  }

  const usedValues = new Set<number>();
  for (let index = 0; index < size; index += 1) {
    usedValues.add(grid.cells[position.row]![index]!);
    usedValues.add(grid.cells[index]![position.column]!);
  }

  for (const regionPosition of getRegionPositions(grid.variant, position)) {
    usedValues.add(grid.cells[regionPosition.row]![regionPosition.column]!);
  }

  return {
    ok: true,
    candidates: Array.from({ length: size }, (_, index) => index + 1).filter(
      (value) => !usedValues.has(value),
    ),
  };
}

/**
 * Returns the first invalid dimension or size constraint for a variant.
 *
 * @param variant Board size and rectangular region dimensions to validate.
 * @returns The first variant error, or `undefined` when the variant is valid.
 */
function validateVariant(
  variant: SudokuVariant,
): SudokuVariantError | undefined {
  if (!Number.isSafeInteger(variant.size) || variant.size < 1) {
    return { kind: "invalid-size" };
  }

  if (
    !Number.isSafeInteger(variant.regionRows) ||
    variant.regionRows < 1 ||
    !Number.isSafeInteger(variant.regionColumns) ||
    variant.regionColumns < 1
  ) {
    return { kind: "invalid-region-dimensions" };
  }

  if (variant.regionRows * variant.regionColumns !== variant.size) {
    return { kind: "region-area-mismatch" };
  }

  if (
    variant.size > MAX_ARRAY_LENGTH ||
    !Number.isSafeInteger(variant.size * variant.size)
  ) {
    return { kind: "grid-size-too-large" };
  }

  return undefined;
}

/**
 * Checks grid shape, variant dimensions, and each cell's numeric range.
 *
 * Duplicate values are deliberately not rejected here; callers such as
 * `analyzeSudokuGrid` need well-formed grids to report those conflicts.
 *
 * @param grid Grid data to validate.
 * @returns Every structural or cell-value error found.
 */
function validateGridInput(grid: SudokuGrid): SudokuGridInputError[] {
  if (
    typeof grid !== "object" ||
    grid === null ||
    typeof grid.variant !== "object" ||
    grid.variant === null ||
    !Array.isArray(grid.cells)
  ) {
    return [{ kind: "invalid-grid" }];
  }

  const variantError = validateVariant(grid.variant);
  if (variantError) {
    return [{ kind: "invalid-variant", reason: variantError }];
  }

  const { size } = grid.variant;
  const shapeErrors: SudokuGridInputError[] = [];
  if (grid.cells.length !== size) {
    shapeErrors.push({
      kind: "invalid-grid-row-count",
      expected: size,
      actual: grid.cells.length,
    });
  }

  for (let row = 0; row < grid.cells.length; row += 1) {
    const values: unknown = grid.cells[row];
    if (!Array.isArray(values)) {
      shapeErrors.push({ kind: "invalid-grid-row", row });
      continue;
    }
    if (values.length !== size) {
      shapeErrors.push({
        kind: "invalid-grid-row-length",
        row,
        expected: size,
        actual: values.length,
      });
    }
  }

  if (shapeErrors.length > 0) {
    return shapeErrors;
  }

  const errors: SudokuGridInputError[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const value: unknown = grid.cells[row]![column];
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < EMPTY_CELL ||
        value > size
      ) {
        errors.push({
          kind: "invalid-cell-value",
          position: { row, column },
          value,
        });
      }
    }
  }

  return errors;
}

/**
 * Returns all coordinates belonging to the region containing a cell.
 *
 * @param variant Board size and region dimensions.
 * @param position Any cell coordinate within the desired region.
 * @returns Region coordinates in row-major order.
 */
function getRegionPositions(
  variant: SudokuVariant,
  position: SudokuPosition,
): SudokuPosition[] {
  const rowStart =
    Math.floor(position.row / variant.regionRows) * variant.regionRows;
  const columnStart =
    Math.floor(position.column / variant.regionColumns) * variant.regionColumns;
  const positions: SudokuPosition[] = [];

  for (let rowOffset = 0; rowOffset < variant.regionRows; rowOffset += 1) {
    for (
      let columnOffset = 0;
      columnOffset < variant.regionColumns;
      columnOffset += 1
    ) {
      positions.push({
        row: rowStart + rowOffset,
        column: columnStart + columnOffset,
      });
    }
  }

  return positions;
}

/**
 * Adds one conflict for each repeated non-empty value in a Sudoku unit.
 *
 * @param unit Unit type represented by `positions`.
 * @param unitIndex Zero-based row, column, or region identifier.
 * @param positions Coordinates belonging to the unit.
 * @param cells Grid values used to find duplicates.
 * @param conflicts Output array receiving any conflicts found.
 */
function addUnitConflicts(
  unit: SudokuUnit,
  unitIndex: number,
  positions: readonly SudokuPosition[],
  cells: readonly (readonly number[])[],
  conflicts: SudokuConflict[],
): void {
  const positionsByValue = new Map<number, SudokuPosition[]>();

  for (const position of positions) {
    const value = cells[position.row]![position.column]!;
    if (value === EMPTY_CELL) {
      continue;
    }

    const matchingPositions = positionsByValue.get(value);
    if (matchingPositions) {
      matchingPositions.push(position);
    } else {
      positionsByValue.set(value, [position]);
    }
  }

  for (const [value, matchingPositions] of positionsByValue) {
    if (matchingPositions.length > 1) {
      conflicts.push({
        unit,
        unitIndex,
        value,
        cellPositions: matchingPositions,
      });
    }
  }
}
