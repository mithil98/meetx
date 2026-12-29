export type Grid = { columns: number; width: number; height: number };

const WIDEST = 16 / 9;

/** Finds the number of columns that makes the tiles as large as possible. */
export function bestGrid(count: number, boxWidth: number, boxHeight: number, gap: number): Grid {
  // Tall 3:4 tiles suit a phone. On a wide screen, squares are the tallest shape, so faces are not cut off.
  const tallest = boxWidth < boxHeight ? 3 / 4 : 1;
  let best: Grid = { columns: 1, width: 0, height: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    let width = (boxWidth - gap * (columns - 1)) / columns;
    let height = (boxHeight - gap * (rows - 1)) / rows;
    if (width <= 0 || height <= 0) continue;
    if (width / height > WIDEST) width = height * WIDEST;
    if (width / height < tallest) height = width / tallest;
    if (width * height > best.width * best.height) {
      best = { columns, width: Math.floor(width), height: Math.floor(height) };
    }
  }
  return best;
}

/** How many tiles one page shows. Small screens show fewer, so faces stay readable. */
export function tilesPerPage(boxWidth: number, boxHeight: number): number {
  const area = boxWidth * boxHeight;
  if (area < 260_000) return 6;
  return area < 600_000 ? 9 : 16;
}
