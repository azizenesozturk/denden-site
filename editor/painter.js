// 32x32 piksel tuvali için çizim yardımcıları.
// Oyundaki painter.js'in aynısı; tek fark tuval boyutunun burada sabit olması
// (oyunda template.js'den 32x40 geliyordu).
export const WIDTH = 32;
export const HEIGHT = 32;

export function createEmptyGrid() {
  return new Array(WIDTH * HEIGHT).fill(null);
}

function drawCell(ctx, x, y, color) {
  if (color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  } else {
    ctx.clearRect(x, y, 1, 1);
  }
}

export function render(ctx, grid) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < grid.length; i++) {
    const color = grid[i];
    if (color) {
      ctx.fillStyle = color;
      ctx.fillRect(i % WIDTH, Math.floor(i / WIDTH), 1, 1);
    }
  }
}

export function paintCell(ctx, grid, x, y, color) {
  const i = y * WIDTH + x;
  if (grid[i] === color) return false;
  grid[i] = color;
  drawCell(ctx, x, y, color);
  return true;
}

// n×n kare damga. Tek n: (x,y) merkez. Çift n: merkez sol-üste kayık, yani
// (x,y) ortadaki 2x2'nin sol-üst hücresi (n=2 → x..x+1). Tuval dışı atlanır.
export function paintStamp(ctx, grid, x, y, color, size = 1) {
  if (size <= 1) return paintCell(ctx, grid, x, y, color);
  const start = Math.floor((size - 1) / 2);
  let changed = false;
  for (let dy = 0; dy < size; dy++) {
    const py = y - start + dy;
    if (py < 0 || py >= HEIGHT) continue;
    for (let dx = 0; dx < size; dx++) {
      const px = x - start + dx;
      if (px < 0 || px >= WIDTH) continue;
      if (paintCell(ctx, grid, px, py, color)) changed = true;
    }
  }
  return changed;
}

// İki hücre arasında Bresenham çizgisi: hızlı sürüklemede boşluk bırakmaz.
export function strokeLine(ctx, grid, from, to, color, size = 1) {
  let x0 = from.x;
  let y0 = from.y;
  const dx = Math.abs(to.x - x0);
  const sx = x0 < to.x ? 1 : -1;
  const dy = -Math.abs(to.y - y0);
  const sy = y0 < to.y ? 1 : -1;
  let err = dx + dy;

  while (true) {
    paintStamp(ctx, grid, x0, y0, color, size);
    if (x0 === to.x && y0 === to.y) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

function pushNeighbors(stack, index) {
  const x = index % WIDTH;
  const y = Math.floor(index / WIDTH);
  if (x > 0) stack.push(index - 1);
  if (x < WIDTH - 1) stack.push(index + 1);
  if (y > 0) stack.push(index - WIDTH);
  if (y < HEIGHT - 1) stack.push(index + WIDTH);
}

// Kova: aynı renkteki bitişik alanı seçili renkle doldurur.
export function bucketFill(ctx, grid, sx, sy, color) {
  const target = grid[sy * WIDTH + sx];
  if (target === color) return;
  const stack = [sy * WIDTH + sx];
  const seen = new Set();

  while (stack.length) {
    const i = stack.pop();
    if (seen.has(i)) continue;
    if (grid[i] !== target) continue;
    seen.add(i);

    grid[i] = color;
    const x = i % WIDTH;
    const y = Math.floor(i / WIDTH);
    drawCell(ctx, x, y, color);
    pushNeighbors(stack, i);
  }
}

export function cellFromEvent(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * WIDTH);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * HEIGHT);
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return null;
  return { x, y };
}
