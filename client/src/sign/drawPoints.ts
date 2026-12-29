import type { Points } from './worker';

const HAND_LINES = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16],
  [13, 17, 18, 19, 20],
  [0, 17],
];
/** Wrist, elbow, shoulder, and the same on the other side. */
const ARM_LINES = [[15, 13, 11, 12, 14, 16]];

/** Draws the found hands and arms over the camera picture. */
export function drawPoints(canvas: HTMLCanvasElement, { leftHand, rightHand, pose }: Points, width: number, height: number) {
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d')!;
  pen.lineCap = pen.lineJoin = 'round';
  const draw = (points: Points['pose'], lines: number[][], colour: string, thick: number) => {
    if (!points) return;
    pen.strokeStyle = colour;
    pen.lineWidth = (thick * width) / 640;
    for (const line of lines) {
      pen.beginPath();
      for (const index of line) pen.lineTo(points[index]!.x * width, points[index]!.y * height);
      pen.stroke();
    }
  };
  draw(pose, ARM_LINES, 'rgb(255 255 255 / 0.6)', 3);
  draw(leftHand, HAND_LINES, '#8ea6ff', 4);
  draw(rightHand, HAND_LINES, '#ffb86b', 4);
}
