// The debug collider view (`?debug=1`, F2, `__game.debug.colliders`): everything that blocks or triggers, as boxes and
// lines in map pixels, made with the same maths the game's collision uses (SpatialSystem's boxes, the feet box movers
// are tested with, the Areas of TriggerSystem). Pure; Game.ts only draws the result.
import type { CollisionShape, ShapePoint } from "@shared/collisionShapes.ts";
import { anchorTileOf } from "@shared/engine/triggerAreas.ts";
import type { World } from "@/ecs/World";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { ColliderComponent } from "@/ecs/components/ColliderComponent";
import { AreaComponent } from "@/ecs/components/AreaComponent";
import { BridgeComponent, ClimbWallComponent } from "@/ecs/components/BridgeComponent";
import { traversalBox } from "@shared/engine/traversal.ts";
import { characterBox, colliderBox, FEET_HALF_WIDTH, FEET_HEIGHT, hasBodyBox, isCharacter, worldShape, type Box } from "@/ecs/systems/SpatialSystem";

/**
 * What a piece is: the map's walls (collision tiles and shapes), its edge, an entity's body (its Collider / StaticBody,
 * the player's included: what a walking character collides by), for a walking character without a body box the tile it
 * takes up against bodies and the feet box it is tested with against walls, an Area (where events trigger), a climbable wall,
 * an edge of a bridge.
 */
export type ColliderKind = "wall" | "edge" | "body" | "character" | "feet" | "area" | "climb" | "bridge-end" | "bridge-rail" | "bridge-drop";

export interface ColliderRect {
  kind: ColliderKind;
  left: number;
  top: number;
  width: number;
  height: number;
  /** False for a body that does not block (a non-solid Collider): drawn faint and dashed. */
  solid: boolean;
}

export interface ColliderLine {
  kind: ColliderKind;
  points: ShapePoint[];
  /** Closed: a solid polygon; open: a wall line. */
  closed: boolean;
  solid: boolean;
}

export interface ColliderView {
  rects: ColliderRect[];
  lines: ColliderLine[];
}

/** The map's own collision as the game holds it (world/CollisionSystem.ts). */
export interface MapCollision {
  tileSize: number;
  /** The tile grid of the collision layer; null without one. */
  grid: { cols: number; rows: number } | null;
  isWall(col: number, row: number): boolean;
  shapes: readonly CollisionShape[];
  /** The walkable area; its edges stop movers. */
  bounds: { width: number; height: number } | null;
}

const rectOf = (kind: ColliderKind, b: Box, solid = true): ColliderRect => ({ kind, left: b.left, top: b.top, width: b.right - b.left, height: b.bottom - b.top, solid });

/** The map's walls: collision tiles merged into runs along each row, the collision shapes and the map's edge. Static per map. */
export function mapColliderView(map: MapCollision): ColliderView {
  const rects: ColliderRect[] = [];
  const ts = map.tileSize;
  if (map.grid) {
    for (let row = 0; row < map.grid.rows; row++) {
      let start = -1;
      for (let col = 0; col <= map.grid.cols; col++) {
        const wall = col < map.grid.cols && map.isWall(col, row);
        if (wall && start < 0) start = col;
        else if (!wall && start >= 0) {
          rects.push({ kind: "wall", left: start * ts, top: row * ts, width: (col - start) * ts, height: ts, solid: true });
          start = -1;
        }
      }
    }
  }
  if (map.bounds) rects.push({ kind: "edge", left: 0, top: 0, width: map.bounds.width, height: map.bounds.height, solid: true });
  const lines = map.shapes.filter((s) => s.points.length >= (s.closed ? 3 : 2)).map((s): ColliderLine => ({ kind: "wall", points: s.points.map((p) => ({ x: p.x, y: p.y })), closed: s.closed, solid: true }));
  return { rects, lines };
}

/**
 * Every entity's body, character box, feet box and Areas where they are now (call it each frame: movers, tweens and
 * platforms move). A body is the entity's own Collider box or polygon (the player's comes from its scene's StaticBody,
 * or the built-in player's 16 x 8): what blocks others, and what a walking character (the player, NPCs) collides by. A
 * walking character without a body box has its character box (a tile, against bodies) and its feet box (against walls). An Area is its box, or its painted tiles and
 * shapes when it lists Area nodes.
 */
export function entityColliderView(world: World, tileSize = 32): ColliderView {
  const rects: ColliderRect[] = [];
  const lines: ColliderLine[] = [];
  for (const [entity, t] of world.view(TransformComponent)) {
    const collider = world.getComponent(entity, ColliderComponent);
    const character = isCharacter(world, entity);
    if (!collider && !character) continue;
    if (collider?.shape === "polygon") {
      const shape = worldShape(t, collider);
      if (shape) lines.push({ kind: "body", points: shape.points, closed: shape.closed, solid: collider.isSolid });
    } else if (collider) {
      rects.push(rectOf("body", colliderBox(t, collider), collider.isSolid));
    }
    // A character with a body box collides by it (drawn above); one without has a tile against bodies and feet against walls.
    if (!character || hasBodyBox(collider)) continue;
    rects.push(rectOf("character", characterBox(collider, t.x, t.y), collider?.isSolid ?? true));
    rects.push(rectOf("feet", { left: t.x - FEET_HALF_WIDTH, right: t.x + FEET_HALF_WIDTH, top: t.y - FEET_HEIGHT, bottom: t.y }));
  }
  for (const [, area, t] of world.view(AreaComponent, TransformComponent)) {
    if (area.areas.length === 0) {
      rects.push(rectOf("area", colliderBox(t, area)));
      continue;
    }
    const at = anchorTileOf(t.x, t.y, tileSize);
    for (const a of area.areas) {
      for (const [dc, dr] of a.cells) rects.push({ kind: "area", left: (at.col + dc) * tileSize, top: (at.row + dr) * tileSize, width: tileSize, height: tileSize, solid: true });
      for (const s of a.shapes) lines.push({ kind: "area", points: s.points.map((p) => ({ x: t.x + p.x, y: t.y + p.y })), closed: s.closed, solid: true });
    }
  }
  for (const [, wall, t] of world.view(ClimbWallComponent, TransformComponent)) rects.push(rectOf("climb", traversalBox(wall.props, t)));
  for (const [, { props }, t] of world.view(BridgeComponent, TransformComponent)) {
    const b = traversalBox(props, t);
    const [tl, tr, br, bl] = [{ x: b.left, y: b.top }, { x: b.right, y: b.top }, { x: b.right, y: b.bottom }, { x: b.left, y: b.bottom }];
    for (const [edge, points] of [[props.top, [tl, tr]], [props.right, [tr, br]], [props.bottom, [br, bl]], [props.left, [bl, tl]]] as const) lines.push({ kind: `bridge-${edge}`, points: [...points], closed: false, solid: edge === "rail" });
  }
  return { rects, lines };
}

/** The dashes of the segment a-b (`on` drawn, `off` skipped, in pixels): how a non-solid body is drawn. */
export function dashes(a: ShapePoint, b: ShapePoint, on: number, off: number): [ShapePoint, ShapePoint][] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0 || on <= 0) return [];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const out: [ShapePoint, ShapePoint][] = [];
  for (let d = 0; d < len; d += on + Math.max(0, off)) {
    const e = Math.min(len, d + on);
    out.push([{ x: a.x + ux * d, y: a.y + uy * d }, { x: a.x + ux * e, y: a.y + uy * e }]);
  }
  return out;
}

/** The corners of a rect, clockwise from the top left. */
export function rectCorners(r: Pick<ColliderRect, "left" | "top" | "width" | "height">): ShapePoint[] {
  return [{ x: r.left, y: r.top }, { x: r.left + r.width, y: r.top }, { x: r.left + r.width, y: r.top + r.height }, { x: r.left, y: r.top + r.height }];
}
