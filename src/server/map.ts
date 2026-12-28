/**
 * Places passages on a flat map, so that passages with a similar meaning are neighbours.
 *
 * This is t-SNE. Each passage has 384 numbers, and a screen has 2. The method first measures how
 * likely two passages are to be neighbours, then moves points until the flat map agrees.
 * Only the closeness of points means something. The axes and big gaps do not.
 */

const NEIGHBOURS = 10;
const ROUNDS = 450;

export function layOut(vectors: number[][]): { x: number; y: number }[] {
  const n = vectors.length;
  if (n < 4) return vectors.map((_, i) => ({ x: 0.3 + 0.2 * i, y: 0.5 }));
  const near = closeness(vectors, Math.min(NEIGHBOURS, (n - 1) / 3));

  // Always start from the same places, so that the map does not jump when the app restarts.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const points = Array.from({ length: n }, () => [random() * 1e-2, random() * 1e-2] as [number, number]);
  const speed = points.map(() => [0, 0] as [number, number]);

  for (let round = 0; round < ROUNDS; round++) {
    const pull = round < 100 ? 8 : 1; // pull neighbours together hard at first
    const flat = new Float64Array(n * n);
    let total = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = points[i]![0] - points[j]![0];
        const dy = points[i]![1] - points[j]![1];
        flat[i * n + j] = flat[j * n + i] = 1 / (1 + dx * dx + dy * dy);
        total += 2 * flat[i * n + j]!;
      }
    }
    const moves = points.map((point, i) => {
      let gx = 0;
      let gy = 0;
      for (let j = 0; j < n; j++) {
        const q = flat[i * n + j]!;
        const force = (pull * near[i * n + j]! - q / total) * q;
        gx += force * (point[0] - points[j]![0]);
        gy += force * (point[1] - points[j]![1]);
      }
      return [4 * gx, 4 * gy] as const;
    });
    for (let i = 0; i < n; i++) {
      for (const axis of [0, 1] as const) {
        speed[i]![axis] = (round < 100 ? 0.5 : 0.8) * speed[i]![axis] - 60 * moves[i]![axis];
        points[i]![axis] += speed[i]![axis];
      }
    }
  }
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const scale = (all: number[]) => {
    const low = Math.min(...all);
    const size = Math.max(...all) - low || 1;
    return (value: number) => 0.04 + (0.92 * (value - low)) / size;
  };
  const [toX, toY] = [scale(xs), scale(ys)];
  return points.map(([x, y]) => ({ x: toX(x), y: toY(y) }));
}

/** For each pair, how likely it is that they are neighbours. */
function closeness(vectors: number[][], neighbours: number): Float64Array {
  const n = vectors.length;
  const result = new Float64Array(n * n);
  const target = Math.log(neighbours);
  for (let i = 0; i < n; i++) {
    const distance = vectors.map((v) => v.reduce((sum, value, k) => sum + (value - vectors[i]![k]!) ** 2, 0));
    // Find how wide to look around this point, so that each point has about the same number
    // of neighbours, in crowded and in empty places.
    let [low, high, width] = [0, Infinity, 1];
    let row: number[] = [];
    for (let attempt = 0; attempt < 50; attempt++) {
      row = distance.map((d, j) => (i === j ? 0 : Math.exp(-d * width)));
      const sum = row.reduce((a, b) => a + b, 0) || 1e-12;
      row = row.map((p) => p / sum);
      const entropy = -row.reduce((a, p) => a + (p > 1e-12 ? p * Math.log(p) : 0), 0);
      if (Math.abs(entropy - target) < 1e-4) break;
      if (entropy > target) [low, width] = [width, high === Infinity ? width * 2 : (width + high) / 2];
      else [high, width] = [width, (low + width) / 2];
    }
    row.forEach((p, j) => {
      result[i * n + j]! += p / (2 * n);
      result[j * n + i]! += p / (2 * n);
    });
  }
  return result;
}
