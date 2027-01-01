// The collision shapes of a map by place, so a test looks at the few near it instead of all of them.
import { pointsBounds, type CollisionShape, type Rect } from "@shared/collisionShapes.ts";

/** The side of a cell of the index (px): a few tiles. */
const CELL = 128;

interface Entry {
  shape: CollisionShape;
  bounds: Rect;
}

export class ShapeIndex {
  private readonly cells = new Map<string, Entry[]>();

  constructor(shapes: readonly CollisionShape[]) {
    for (const shape of shapes) {
      if (shape.points.length === 0) continue;
      const bounds = pointsBounds(shape.points);
      for (let row = Math.floor(bounds.top / CELL); row <= Math.floor(bounds.bottom / CELL); row++) {
        for (let col = Math.floor(bounds.left / CELL); col <= Math.floor(bounds.right / CELL); col++) {
          const key = `${col},${row}`;
          const cell = this.cells.get(key);
          if (cell) cell.push({ shape, bounds });
          else this.cells.set(key, [{ shape, bounds }]);
        }
      }
    }
  }

  /** Whether `test` holds for a shape whose bounds touch the box. One that lies in several cells may be asked more than once. */
  public some(left: number, top: number, right: number, bottom: number, test: (shape: CollisionShape) => boolean): boolean {
    if (this.cells.size === 0) return false;
    for (let row = Math.floor(top / CELL); row <= Math.floor(bottom / CELL); row++) {
      for (let col = Math.floor(left / CELL); col <= Math.floor(right / CELL); col++) {
        for (const { shape, bounds: b } of this.cells.get(`${col},${row}`) ?? []) {
          if (b.left <= right && b.right >= left && b.top <= bottom && b.bottom >= top && test(shape)) return true;
        }
      }
    }
    return false;
  }
}
