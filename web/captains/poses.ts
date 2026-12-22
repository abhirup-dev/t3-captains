import type { Face } from "./model";

export type Mood = "awake" | "working" | "attention";
type Picture = ReadonlyArray<string>;

export interface Pose {
  /** One picture, or two that alternate. The first shows when motion is off. */
  readonly frames: ReadonlyArray<Picture>;
  /** How long both pictures take together. */
  readonly seconds?: number;
  /** How the whole face moves. Only for a captain that needs you. */
  readonly move?: "swim" | "launch" | "fidget" | "jump";
}

/** Swaps rows of a picture, by row number. */
const change = (picture: Picture, rows: Readonly<Record<number, string>>): Picture =>
  picture.map((row, index) => rows[index] ?? row);

/** The nap picture, and the same with its "Z" shrunk to a dot. */
const nap = (picture: Picture): Pose => ({
  frames: [
    picture,
    picture.map((row, index) =>
      index > 3 ? row : index === 3 ? row.replace("gggg", "g") : row.replaceAll("g", "."),
    ),
  ],
  seconds: 4,
});

/*
 * The outline alone should tell the mood: asleep under a "Z" when idle, at its job when working, wild
 * when it needs you. Fire is only for a captain that needs you. For the letters, see PAINT in PixelAvatar.tsx.
 */

// ---- ghost: naps, thin and limp, sits down fat behind a laptop, swims at you with its arms up

const ghostNap: Picture = [
  "..........gggg",
  "............g.",
  "...####....g..",
  ".########.gggg",
  "##########....",
  "##########....",
  "#ddd##ddd#....",
  "##########....",
  "##########....",
  "##########....",
  "##########....",
  "##########....",
  "##.####.##....",
  ".#..##..#.....",
];

const ghostDesk: Picture = [
  "",
  "",
  "",
  "",
  "",
  "....######....",
  "..##########..",
  ".############.",
  "####oo##oo####",
  "####po##po####",
  "##############",
  "##gggggggggg##",
  "##ggggccgggg##",
  "##gggggggggg##",
];

const ghostPanic: Picture = [
  "#...######...#",
  "##.########.##",
  "##############",
  ".############.",
  ".##ooo##ooo##.",
  ".##opo##opo##.",
  ".##ooo##ooo##.",
  ".############.",
  ".####dddd####.",
  ".####dddd####.",
  ".############.",
  ".###.####.###.",
  "..#...##...#..",
];

// ---- rocket: parked on its pad, flies level past the stars, blasts off

const rocketPad: Picture = [
  "......##..gggg",
  ".....####...g.",
  "....######.g..",
  "....######gggg",
  "...########...",
  "...#dd##dd#...",
  "...########...",
  "...########...",
  "..##########..",
  ".###.####.###.",
  ".##..####..##.",
  ".#....##....#.",
  "gggggggggggggg",
  "..gg......gg..",
];

const rocketCruise: Picture = [
  "........g.....",
  "",
  "..##..........",
  "..####........",
  "...########...",
  "...###oo#oo#..",
  "gg.###op#op###",
  "...###oo#oo###",
  "gg.#########..",
  "...########...",
  "..####........",
  "..##..........",
  "",
  ".....g.......g",
];

const rocketBlast: Picture = [
  "......##......",
  ".....####.....",
  "....######....",
  "...#oo##oo#...",
  "...#op##po#...",
  "...#oo##oo#...",
  "...########...",
  ".#.###dd###.#.",
  "##.###dd###.##",
  "##############",
  "##..######..##",
  "....fyyyyf....",
  "....fyyyyf....",
  ".....fyyf.....",
  "......ff......",
];

// ---- glasses: lids shut and brows slack, frowns over a book, eyes and brows all over the place

const glassesNap: Picture = [
  "..........gggg",
  "............g.",
  "...........g..",
  "...###..##gggg",
  ".####....####.",
  ".##........##.",
  "######..######",
  "######oo######",
  "#bbbb#oo#bbbb#",
  "#bbbb#..#bbbb#",
  "#dddd#..#dddd#",
  "#bbbb#..#bbbb#",
  "##bb##..##bb##",
  ".####....####.",
];

const glassesRead: Picture = [
  ".###......###.",
  "..####..####..",
  "....##..##....",
  "",
  "######..######",
  "######oo######",
  "#oooo#oo#oooo#",
  "#oooo#..#oooo#",
  "#ppoo#..#ppoo#",
  "#ppoo#..#ppoo#",
  "##oo##..##oo##",
  ".####....####.",
  "wwwwww..wwwwww",
  "wggggwwwwggggw",
];

const glassesPanic: Picture = [
  "..###.........",
  ".#####...###..",
  "........#####.",
  "",
  "######..######",
  "######oo######",
  "#oooo#oo#oooo#",
  "#oopp#..#ppoo#",
  "#oopp#..#ppoo#",
  "#oooo#..#oooo#",
  "##oo##..##oo##",
  ".####....####.",
];

// ---- hard hat: slumps and snores, hammers, jumps out of its hat

const hatNap: Picture = [
  "..........gggg",
  "............g.",
  "...........g..",
  "...######.gggg",
  "..########....",
  "..########....",
  "############..",
  ".#x#x##x#x#...",
  ".##x####x##...",
  ".#x#x##x#x#...",
  ".##########...",
  "############..",
  "####....####..",
];

const hatHammer: Picture = [
  "..######......",
  ".########.ggg.",
  ".########.ggg.",
  "##########.n..",
  "...........n..",
  "#ops##ops#.n..",
  "#opp##opp##n..",
  "#ooo##ooo###..",
  ".########.....",
  ".###..###.....",
  ".########.....",
  "..##..##....g.",
  "..##..##....g.",
];

const hatPanic: Picture = [
  "....######....",
  "...########...",
  "...########...",
  ".############.",
  "#............#",
  "#.##########.#",
  "###ooo##ooo###",
  "..#opo##opo#..",
  "..#ooo##ooo#..",
  "..####dd####..",
  "..####dd####..",
  "..##########..",
  "...##....##...",
  "..##......##..",
];

/** Faces that act. The others blink, and jump when they need you. */
export const POSES: Partial<Record<Face, Readonly<Record<Mood, Pose>>>> = {
  ghost: {
    awake: nap(ghostNap),
    working: {
      frames: [ghostDesk, change(ghostDesk, { 9: "####op##op####", 12: "##gggggggggg##" })],
      seconds: 2,
    },
    attention: {
      frames: [
        ghostPanic,
        change(ghostPanic, {
          0: "....######....",
          1: "..##########..",
          2: ".############.",
          3: "##############",
          4: "###ooo##ooo###",
          5: "###opo##opo###",
          6: "#.#ooo##ooo#.#",
          9: ".#####dd#####.",
          11: ".##.###.####..",
          12: ".#...#...##...",
        }),
      ],
      seconds: 0.4,
      move: "swim",
    },
  },
  rocket: {
    awake: nap(rocketPad),
    working: {
      frames: [
        rocketCruise,
        change(rocketCruise, {
          0: ".....g.......g",
          6: ".g.###op#op###",
          7: "g..###oo#oo###",
          8: ".g.#########..",
          13: "..g.......g...",
        }),
      ],
      seconds: 1.2,
    },
    attention: {
      frames: [
        rocketBlast,
        [
          ...change(rocketBlast, {
            12: "...ffyyyyff...",
            13: "...f.fyyf.f...",
            14: ".....fyyf.....",
          }),
          "....f.ff.f....",
          "......f.......",
        ],
      ],
      seconds: 0.2,
      move: "launch",
    },
  },
  glasses: {
    awake: nap(glassesNap),
    working: {
      frames: [glassesRead, change(glassesRead, { 8: "#oopp#..#oopp#", 9: "#oopp#..#oopp#" })],
      seconds: 2.4,
    },
    attention: {
      frames: [
        glassesPanic,
        change(glassesPanic, {
          0: ".........###..",
          1: "..###...#####.",
          2: ".#####........",
          7: "#ppoo#..#oopp#",
          8: "#ppoo#..#oopp#",
        }),
      ],
      seconds: 0.4,
      move: "fidget",
    },
  },
  "hard-hat": {
    awake: nap(hatNap),
    working: {
      frames: [
        hatHammer,
        change(hatHammer, {
          1: ".########.....",
          2: ".########.....",
          3: "##########....",
          4: "",
          5: "#ops##ops#....",
          6: "#opp##opp#....",
          7: "#ooo##ooo##...",
          8: ".########.#...",
          9: ".###..###.nggg",
          10: ".########..ggg",
        }),
      ],
      seconds: 1.6,
    },
    attention: {
      frames: [
        hatPanic,
        change(hatPanic, {
          4: "",
          5: "",
          6: "..##########..",
          7: "#.#ooo##ooo#.#",
          8: "###opo##opo###",
          9: "..#ooo##ooo#..",
          10: "..####dd####..",
          12: "..##########..",
          13: "..##......##..",
        }),
      ],
      seconds: 0.36,
      move: "jump",
    },
  },
};
