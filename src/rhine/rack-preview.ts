import type { ArchiveCell } from "./archive-loop";
import { sameCell } from "./archive-loop";

// The overview has a fixed 59° yaw and 19° elevation. Cache the three
// exposed faces once, then position them with the actual long-lens camera.
const yaw = 59 * Math.PI / 180, pitch = 19 * Math.PI / 180;
const xx = Math.cos(yaw), zx = Math.sin(yaw);
const xy = -zx * Math.sin(pitch), zy = xx * Math.sin(pitch);
const up = Math.cos(pitch), depth = .35, width = 5, height = 3.7;
const left = zx * depth, top = -xy * width + zy * depth;
const w = xx * width + left, h = height * up + top;

function cassette() {
  const canvas = document.createElement("canvas");
  const scale = 140;
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(h * scale);
  const c = canvas.getContext("2d")!;
  const face = (a: number, b: number, d: number, e: number) => {
    c.setTransform(a * scale, b * scale, d * scale, e * scale, left * scale, top * scale);
  };
  const gradient = (x: number, y: number, colors: string[]) => {
    const fill = c.createLinearGradient(0, 0, x, y);
    colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
    c.fillStyle = fill;
  };
  face(-zx, -zy, 0, up);
  gradient(depth, 0, ["#d7cec5", "#e4dad0", "#ded6ce", "#ddd5cc", "#d2c9bf"]);
  c.fillRect(-.012, -.012, depth + .012, height);
  gradient(0, height, ["#fff9ee40", "#eaded600", "#6e533845"]);
  c.fillRect(0, 0, depth, height);
  face(xx, xy, -zx, -zy);
  gradient(0, depth, ["#f4eee8", "#fffaf5", "#f8f3ee", "#eee7df"]);
  c.fillRect(0, -.012, width, depth + .012);
  c.fillStyle = "#ede3d8";
  c.fillRect(.22, 0, .25, .045);
  face(xx, xy, 0, up);
  gradient(0, .65, ["#f5eee7", "#e4d7c9", "#d0bba6", "#b8a18c", "#9e8873"]);
  c.fillRect(0, 0, width, height);
  gradient(.34, 0, ["#f3ece5a6", "#fffcf730", "#fff9ef00"]);
  c.fillRect(0, 0, width, height);
  c.fillStyle = "#f3e9dc";
  c.fillRect(.22, 0, .25, .21);
  c.fillStyle = "#fff7";
  c.fillRect(.035, .015, .017, height);
  c.fillRect(0, 0, width, .012);
  c.translate(4.86, .125);
  c.beginPath();
  c.arc(0, 0, .063, 0, Math.PI * 2);
  gradient(.046, .028, ["#918a82", "#d6d3cb", "#817b77", "#b5b2ad"]);
  c.fill();
  c.strokeStyle = "#877f76";
  c.lineWidth = .008;
  c.stroke();
  c.rotate(.55);
  c.fillStyle = "#645e5b";
  c.fillRect(-.035, -.008, .07, .016);
  c.fillRect(-.008, -.035, .016, .07);
  return canvas;
}

type Tile = { cell: ArchiveCell; x: number; y: number; unit: number; fade: number };

export class RackPreview {
  readonly canvas = document.createElement("canvas");
  private ctx = this.canvas.getContext("2d", { alpha: false })!;
  private tile = cassette();
  private tiles: Tile[] = [];

  resize(bounds: DOMRect) {
    const ratio = Math.min(devicePixelRatio, 1.25, Math.sqrt(2_073_600 / Math.max(1, bounds.width * bounds.height)));
    const width = Math.max(1, Math.round(bounds.width * ratio));
    const height = Math.max(1, Math.round(bounds.height * ratio));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  add(cell: ArchiveCell, ndcX: number, ndcY: number, span: number, distance: number) {
    const { width, height } = this.canvas;
    const unit = height / span;
    const x = (1 + ndcX) * width / 2, y = (1 - ndcY) * height / 2;
    if (x - left * unit > width || x + (w - left) * unit < 0 ||
        y - top * unit > height || y + (h - top) * unit < 0) return;
    this.tiles.push({ cell, x, y, unit, fade: Math.min(1, Math.max(0, (distance - 4) / 16)) });
  }

  draw(selected: ArchiveCell, label: HTMLCanvasElement) {
    const c = this.ctx;
    c.fillStyle = "#d0bcab";
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.tiles.sort((a, b) => b.cell.lane - a.cell.lane || a.cell.row - b.cell.row);
    for (const { cell, x, y, unit, fade } of this.tiles) {
      c.globalAlpha = 1 - fade * fade;
      c.drawImage(this.tile, x - left * unit, y - top * unit, w * unit, h * unit);
      if (sameCell(cell, selected)) {
        c.setTransform(xx * unit, xy * unit, 0, up * unit, x, y);
        c.fillStyle = "#f7f5f19c";
        c.fillRect(0, 0, width, height);
        c.drawImage(label, .645, .43, .99, .46);
        c.resetTransform();
      }
    }
    c.globalAlpha = 1;
    const mist = c.createLinearGradient(0, 0, 0, this.canvas.height);
    mist.addColorStop(0, "#eae5e1fa");
    mist.addColorStop(.23, "#eae5e120");
    mist.addColorStop(.47, "#eae5e100");
    mist.addColorStop(.8, "#eae5e120");
    mist.addColorStop(1, "#eae5e1ea");
    c.fillStyle = mist;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    return this.tiles.length;
  }

  clear() { this.tiles.length = 0; }

  pick(u: number, v: number) {
    // Test only visible faces, front to back. No mesh raycasting on hover.
    for (let i = this.tiles.length - 1; i >= 0; i--) {
      const { cell, x, y, unit } = this.tiles[i];
      const dx = (u * this.canvas.width - x) / unit;
      const dy = (v * this.canvas.height - y) / unit;
      const z = (dy - dx * xy / xx) / (zy - zx * xy / xx);
      const across = (dx - z * zx) / xx;
      if (z >= -depth && z <= 0 && across >= 0 && across <= width) return cell;
      const edge = dx < 0 ? dx * zy / zx : dx * xy / xx;
      if (dx >= -left && dx <= width * xx && dy >= edge && dy <= edge + height * up) return cell;
    }
    return null;
  }
}
