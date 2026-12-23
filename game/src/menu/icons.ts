// The menu's pixel icons: one string per row, `#` = a filled pixel.

export const MENU_ICONS = {
  map: ["...#####...", "..#######..", ".###...###.", ".##.....##.", ".##.....##.", ".###...###.", "..#######..", "..#######..", "...#####...", "....###....", ".....#....."],
  save: ["##########.", "#..####.##.", "#..####.###", "#..####..##", "#........##", "#.######.##", "#.#....#.##", "#.#.##.#.##", "#.#....#.##", "#.######.##", "###########"],
  settings: ["....###....", ".#..###..#.", ".#########.", "..##...##..", "###.....###", "###.....###", "###.....###", "..##...##..", ".#########.", ".#..###..#.", "....###...."],
  debug: ["..#.....#..", "...#...#...", "...#####...", "#.#######.#", ".####.####.", "..###.###..", "#####.#####", "..###.###..", ".####.####.", "#.###.###.#", "...##.##..."],
} as const satisfies Record<string, readonly string[]>;

/** An SVG path that fills the icon's pixels (each one unit), runs of a row in one rectangle. */
export function iconPath(rows: readonly string[]): string {
  let d = "";
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/#+/g)) d += `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`;
  });
  return d;
}
