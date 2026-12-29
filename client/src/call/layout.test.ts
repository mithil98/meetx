import { expect, test } from 'vitest';
import { bestGrid, tilesPerPage } from './layout';

test('tiles always fit inside the box', () => {
  for (const [w, h] of [[1400, 760], [390, 600], [800, 300]] as const) {
    for (let count = 1; count <= 16; count++) {
      const { columns, width, height } = bestGrid(count, w, h, 8);
      const rows = Math.ceil(count / columns);
      expect(width).toBeGreaterThan(0);
      expect(columns * width + (columns - 1) * 8).toBeLessThanOrEqual(w);
      expect(rows * height + (rows - 1) * 8).toBeLessThanOrEqual(h);
    }
  }
});

test('people sit side by side on a wide screen and one above the other on a phone', () => {
  expect(bestGrid(2, 1400, 700, 8).columns).toBe(2);
  expect(bestGrid(2, 390, 640, 8).columns).toBe(1);
  expect(bestGrid(4, 1400, 760, 8).columns).toBe(2);
});

test('small screens show fewer people per page', () => {
  expect(tilesPerPage(390, 600)).toBe(6);
  expect(tilesPerPage(1400, 760)).toBe(16);
});
