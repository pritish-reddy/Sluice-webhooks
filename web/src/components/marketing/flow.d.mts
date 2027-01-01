export function drawFlow(
  canvas: HTMLCanvasElement,
  seconds: number,
  themeMix?: number,
): void;
export function mountFlow(
  canvas: HTMLCanvasElement,
  pointer?: { x: number; y: number },
  pulse?: { current: number | null },
): () => void;
