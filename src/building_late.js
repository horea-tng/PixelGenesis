// How buildings that already stood in older times look in the later ages (section 17: a new age changes what
// is built): brick cottages, suburban houses and villas instead of timber framing, blocks of flats, silos,
// container quays, supermarkets. Drawn with the kit of building_art.js, which hands it over (K). LATE[type][era]:
// the drawing from that age on. Original art.
export function lateBuildings(K) {
  const { M, PLASTER, PANE, LIT, five, rgb, dyed, wall, gable, slope, spire, flat, win, door, chimney, crate, barrel, bush, flag, awning, lamp, disc } = K;
  const OLIVE = five('#2c3322', '#414a30', '#5b6642', '#7a855a', '#9ba578'), WOOD = five('#5a3517', '#7d4c22', '#a3672f', '#c58644', '#e0a963'), SOLAR = [rgb('#142a52'), rgb('#2c5590'), rgb('#7fb2e0')];
  const slate = (R) => dyed(M.dark, R, 0.5);
  const glass = (g, x, y, w, h, bar = 4) => g.rect(x, y, w, h, (i, j) => (i % bar === bar - 1 ? M.metal[1] : j === h - 1 ? PANE[1] : (i + j) % 7 === 1 ? PANE[1] : PANE[0]));
  const solar = (g, x, y, w, h) => g.rect(x, y, w, h, (i, j) => (i === 0 && j === h - 1 ? SOLAR[2] : i % 3 === 2 || j === 0 ? SOLAR[1] : SOLAR[0]));
  const lawn = (g, x, y, w) => g.rect(x, y, w, 1, (i) => M.leaf[2 + (i % 3 === 0 ? 1 : 0)]);
  const garage = (g, x, y, w = 7, h = 6) => { g.rect(x - 1, y, w + 2, h + 1, M.white[2]); g.rect(x, y, w, h, (i, j) => M.white[j % 2 ? 3 : 1]); };
  const silo = (g, x, w, h) => { g.rect(x, 0, w, h, (i, j) => (j % 5 === 4 ? M.metal[2] : M.metal[i < 2 ? 4 : i < w - 2 ? 3 : 1])); spire(g, x, h, w, 4, M.metal, { over: 0, round: true }); };
  const light = (g, v) => [M.white, PLASTER[0], PLASTER[2], PLASTER[1]][((g.salt >> 2) + v) % 4];
  return {
    house: {
      6(g, { R, v }) { // workers' cottages: brick, slate, sash windows
        const S = slate(R), o = { sill: M.marble, frame: null };
        if (v === 0) { // a pair under one roof
          chimney(g, 3, 19, 6, M.brick); chimney(g, 18, 19, 6, M.brick); wall(g, 1, 0, 22, 12, 'brick', { base: 1 }); for (const x of [3, 19]) { win(g, x, 2, 2, 3, o); win(g, x, 8, 2, 3, o); } for (const x of [8, 14]) win(g, x, 8, 2, 3, o); door(g, 8, 0, 2, 5, { frame: M.marble, R }); door(g, 14, 0, 2, 5, { frame: M.marble, R }); slope(g, 1, 12, 22, 9, S, { kind: 'slate' });
        } else if (v === 1) { // a gable with a bay window
          wall(g, 14, 0, 9, 8, 'brick', { base: 1 }); win(g, 18, 3, 2, 3, o); slope(g, 14, 8, 9, 7, S, { kind: 'slate', lean: 0.3 }); chimney(g, 17, 13, 8, M.brick);
          wall(g, 2, 0, 13, 12, 'brick', { base: 1 }); door(g, 10, 0, 3, 6, { frame: M.marble, R }); g.rect(3, 1, 6, 5, (i, j) => (i % 2 ? PANE[j > 2 ? 1 : 0] : M.white[4])); g.rect(3, 6, 6, 1, M.white[4]); win(g, 4, 8, 2, 3, o); win(g, 10, 8, 2, 3, o); gable(g, 2, 12, 13, 7, 6, S, { kind: 'slate', face: 'brick', trim: M.marble });
        } else if (v === 2) { // a terrace of three
          for (const x of [2, 10, 18]) chimney(g, x, 18, 5, M.brick); wall(g, 0, 0, 24, 12, 'brick', { base: 1 }); for (let k = 0; k < 3; k++) { door(g, 1 + k * 8, 0, 2, 5, { frame: M.marble, R }); win(g, 5 + k * 8, 2, 2, 3, o); win(g, 2 + k * 8, 8, 2, 3, o); win(g, 5 + k * 8, 8, 2, 3, o); } slope(g, 0, 12, 24, 8, S, { kind: 'slate', lean: 0.1, over: 1 });
        } else { // a cottage with a porch and a garden
          chimney(g, 4, 17, 6, M.brick); wall(g, 2, 0, 20, 9, 'brick', { base: 1 }); win(g, 5, 3, 2, 3, o); win(g, 17, 3, 2, 3, o); door(g, 11, 0, 3, 6, { frame: M.marble, R }); slope(g, 2, 9, 20, 10, S, { kind: 'slate' }); gable(g, 9, 8, 7, 4, 3, S, { kind: 'slate', face: M.white, over: 1, trim: M.marble }); bush(g, 0, 0, 5, '#e8556a'); bush(g, 18, 0, 5, '#f4d24a');
        }
      },
      7(g, { R, v }) { // the suburbs: light walls, low roofs, big windows, a garage
        const p = light(g, v);
        if (v === 0) {
          wall(g, 13, 0, 10, 8, p, { noEave: true }); garage(g, 15, 0); slope(g, 13, 8, 10, 4, R, { lean: 0.15, over: 1 });
          wall(g, 1, 0, 13, 9, p, { base: 1 }); glass(g, 3, 2, 5, 5, 3); door(g, 10, 0, 3, 6, { frame: M.white, R: WOOD }); gable(g, 1, 9, 13, 5, 6, R, { face: p, trim: M.white }); win(g, 7, 10, 2, 2, { glass: 1, frame: null }); lawn(g, 0, -1, 14); bush(g, 0, 0, 3);
        } else if (v === 1) { // a bungalow with a panorama window
          wall(g, 1, 0, 22, 8, p, { base: 1 }); glass(g, 3, 2, 9, 5, 5); door(g, 14, 0, 3, 6, { frame: M.white, R }); win(g, 19, 3, 3, 3, { glass: 1, frame: M.white }); slope(g, 1, 8, 22, 6, R, { lean: 0.5 }); g.rect(17, 13, 3, 3, M.white[3]); lawn(g, 0, -1, 24); bush(g, 0, 0, 4, '#f4d24a');
        } else if (v === 2) { // two floors and a balcony
          wall(g, 2, 0, 14, 16, p, { noEave: true }); glass(g, 4, 2, 6, 5, 4); door(g, 12, 0, 3, 6, { frame: M.white, R: WOOD }); glass(g, 4, 10, 6, 4, 3); win(g, 12, 10, 2, 3, { glass: 1, frame: M.white }); g.rect(3, 8, 9, 2, (i, j) => (j ? M.white[4] : i % 2 ? M.white[3] : M.metal[1]));
          slope(g, 2, 16, 14, 6, R, { lean: 0.6 }); wall(g, 16, 0, 7, 7, p, { noEave: true }); garage(g, 17, 0, 5, 5); flat(g, 16, 7, 7, 4, M.white); lawn(g, 0, -1, 16);
        } else { // a ranch house with a pool
          wall(g, 1, 4, 22, 8, p, { base: 1 }); glass(g, 3, 6, 7, 5, 4); door(g, 12, 4, 3, 6, { frame: M.white, R }); win(g, 18, 7, 3, 3, { glass: 1, frame: M.white }); slope(g, 1, 12, 22, 6, R, { lean: 0.45 }); lawn(g, 0, 3, 24); lawn(g, 0, 2, 24); lawn(g, 0, 1, 24); lawn(g, 0, 0, 24);
          g.rect(2, 0, 11, 4, M.white[4]); g.rect(3, 1, 9, 2, (i, j) => M.water[(i + j) % 4 ? 3 : 4]); g.rect(17, 0, 1, 5, M.white[2]); g.rect(15, 5, 5, 1, R[4]); g.rect(16, 6, 3, 1, R[3]);
        }
      },
      8(g, { R, v }) { // villas: white boxes, glass, timber, solar panels
        if (v === 0) { // an upper floor that juts out over the lower one
          wall(g, 4, 0, 18, 9, 'white', { noEave: true }); glass(g, 6, 1, 9, 7, 5); door(g, 17, 0, 3, 7, { frame: M.metal, R: WOOD }); wall(g, 0, 9, 17, 8, 'white', { noEave: true }); glass(g, 2, 11, 9, 5, 5); g.rect(12, 9, 5, 8, (i, j) => WOOD[i % 2 ? 2 : 3]); g.rect(0, 9, 17, 1, M.metal[1]); flat(g, 0, 17, 17, 6, M.white); g.rect(0, 16, 17, 2, (i, j) => R[j ? 4 : 2]); solar(g, 3, 19, 9, 3); flat(g, 17, 9, 5, 5, M.white, { floor: M.leaf }); bush(g, 0, 0, 4);
        } else if (v === 1) { // a glass pavilion under a green roof
          wall(g, 1, 0, 22, 9, 'white', { noEave: true }); glass(g, 2, 0, 13, 8, 4); g.rect(15, 0, 7, 9, (i, j) => WOOD[i % 2 ? 2 : 3]); door(g, 17, 0, 3, 7, { frame: M.metal, R }); g.rect(0, 9, 24, 2, (i, j) => R[j ? 4 : 2]); flat(g, 1, 11, 22, 7, M.white, { floor: M.leaf }); solar(g, 14, 13, 7, 4); lawn(g, 0, -1, 24);
        } else if (v === 2) { // a timber cube with one huge window
          wall(g, 3, 0, 18, 18, 'white', { noEave: true }); g.rect(3, 0, 18, 18, (i, j) => WOOD[i % 3 === 2 ? 1 : (i * 7 + j) % 11 ? 3 : 2]); glass(g, 5, 9, 10, 7, 5); glass(g, 5, 1, 6, 6, 3); door(g, 15, 0, 3, 7, { frame: M.metal, R }); g.rect(3, 8, 18, 1, M.dark[1]); flat(g, 3, 18, 18, 6, M.dark); g.rect(2, 17, 20, 2, (i, j) => R[j ? 4 : 2]); solar(g, 6, 20, 11, 3); bush(g, 0, 0, 3); bush(g, 20, 0, 4);
        } else { // two houses, mirrored, a line of colour between the floors
          for (const [x, s] of [[0, 0], [12, 1]]) { wall(g, x, 0, 12, 15, 'white', { noEave: true }); glass(g, x + (s ? 1 : 6), 1, 5, 6, 3); door(g, x + (s ? 8 : 2), 0, 2, 6, { frame: M.metal, R: WOOD }); glass(g, x + 2, 9, 8, 4, 4); g.rect(x, 7, 12, 1, R[4]); flat(g, x, 15, 12, 6, M.white, s ? { floor: M.leaf } : {}); g.rect(x, 14, 12, 2, (i, j) => R[j ? 4 : 2]); } solar(g, 2, 16, 8, 4); g.rect(11, 0, 1, 20, M.metal[2]);
        }
      },
    },
    tenement: {
      7(g, { R, v }) { // a block of panels, loggias in the kingdom's colour, shops below
        const W = 22, h = [34, 40, 29, 34][v], m = v & 1 ? 'concrete' : 'white';
        wall(g, 1, 0, W, h, m, { noEave: true }); for (let y = 9; y < h - 3; y += 5) for (const x of [2, 9, 16]) { g.rect(x, y, 6, 4, (i, j) => (i === 0 || i === 5 ? M[m][1] : PANE[j > 2 ? 1 : 0])); g.rect(x, y, 6, 1, ((y / 5 | 0) + x) % 2 ? R[3] : M.white[4]); }
        glass(g, 2, 0, 20, 6, 5); g.rect(1, 6, W, 2, (i, j) => (j ? R[4] : R[2])); flat(g, 1, h, W, 8, M[m], { floor: M.concrete }); g.rect(5, h + 3, 5, 4, (i, j) => M.metal[j === 3 ? 4 : i === 4 ? 1 : 2]); for (const x of [14, 18]) { g.rect(x, h + 3, 1, 8, M.metal[2]); g.rect(x - 1, h + 9, 3, 1, M.metal[3]); }
      },
      8(g, { R, v }) { // green flats: white bands, timber, plants on every balcony
        const W = 22, h = [36, 42, 31, 36][v]; wall(g, 1, 0, W, h, 'white', { noEave: true });
        for (let y = 8; y < h - 3; y += 6) { glass(g, 2, y, 20, 4, 5); g.rect(v & 1 ? 2 : 13, y, 8, 4, (i) => WOOD[i % 2 ? 2 : 3]); g.rect(0, y - 1, 24, 1, M.white[4]); g.rect(0, y - 2, 24, 1, M.white[2]); for (let i = (y / 6 | 0) % 2; i < 22; i += 3) if (g.rnd(i, y) < 0.75) { g.set(1 + i, y, M.leaf[3]); g.set(2 + i, y, M.leaf[2]); g.set(1 + i, y + 1, M.leaf[4]); } }
        glass(g, 2, 0, 20, 5, 5); g.rect(0, 5, 24, 1, R[4]); flat(g, 1, h, W, 8, M.white, { floor: M.leaf }); g.rect(0, h - 1, 24, 2, (i, j) => R[j ? 4 : 2]); solar(g, 4, h + 2, 11, 5); g.rect(17, h + 2, 4, 5, (i, j) => M.white[j === 4 ? 4 : i === 3 ? 1 : 3]);
      },
    },
    apartment: {
      8(g, { R, v }) { // rounded flats of glass and white bands, a garden on the roof
        const h = [48, 54, 43, 50][v], W = 22; wall(g, 1, 0, W, h, 'glass', { noEave: true }); for (let y = 6; y < h; y += 5) { g.rect(0, y, 24, 2, (i, j) => M.white[j ? 4 : i > 19 ? 1 : 2]); if (y > 6) for (const x of v & 1 ? [2, 10] : [6, 17]) { g.rect(x, y + 2, 4, 1, M.leaf[3]); g.set(x + 1, y + 3, M.leaf[4]); } }
        g.rect(v & 2 ? 4 : 16, 6, 3, h - 6, (i, j) => (j % 5 < 2 ? R[4] : R[2])); glass(g, 6, 0, 12, 6, 4); g.rect(5, 6, 14, 1, LIT[0]); flat(g, 1, h, W, 8, M.white, { floor: M.leaf }); solar(g, 3, h + 2, 8, 4); g.rect(14, h + 2, 6, 5, (i, j) => M.glass[j === 4 ? 4 : i === 5 ? 1 : 3]); bush(g, 0, 0, 4); bush(g, 20, 0, 4);
      },
    },
    granary: {
      6(g, { R }) { // a brick storehouse with a hoist
        const S = slate(R); wall(g, 2, 0, 19, 14, 'brick', { base: 1 }); for (const x of [4, 13]) { g.rect(x, 0, 6, 8, (i, j) => (i === 0 || i === 5 || j === 7 ? M.marble[3] : M.plank[i % 2 ? 2 : 1])); } win(g, 6, 10, 2, 2, { frame: M.marble }); win(g, 15, 10, 2, 2, { frame: M.marble }); gable(g, 2, 14, 19, 9, 7, S, { kind: 'slate', face: 'brick', trim: M.marble }); g.rect(10, 15, 4, 5, K.HOLE); g.rect(11, 20, 2, 1, M.metal[3]); g.rect(12, 12, 1, 8, M.sand[4]); crate(g, 10, 0, 3); crate(g, 0, 0, 4);
      },
      7(g, { R }) { // steel silos and a shed
        silo(g, 1, 8, 26); silo(g, 10, 7, 21); g.rect(4, 29, 12, 1, M.metal[2]); g.rect(15, 14, 1, 15, M.metal[2]); g.rect(1, 13, 8, 2, R[3]); wall(g, 14, 0, 10, 9, 'metal'); g.rect(16, 0, 6, 6, (i, j) => M.white[j % 2 ? 3 : 1]); slope(g, 14, 9, 10, 4, R, { kind: 'metal', lean: 0.1, over: 1 });
      },
    },
    dock: {
      6(g, { R, v }) { // a brick shed and an iron crane
        for (const x of [1, 8, 15, 22]) g.rect(x, -2, 1, 5, M.beam[1]); g.rect(0, 2, 24, 9, (i, j) => (j < 2 ? M.plank[j] : i % 4 === 3 ? M.plank[1] : M.plank[3])); wall(g, 1, 8, 11, 8, 'brick'); g.rect(4, 8, 5, 6, (i, j) => M.metal[j % 2 ? 2 : 3]); slope(g, 1, 16, 11, 5, slate(R), { kind: 'slate' });
        g.rect(17, 7, 4, 3, M.metal[1]); g.rect(18, 9, 2, 15, (i) => M.metal[i ? 1 : 3]); for (let k = 0; k < 9; k++) g.rect(19 - k * 1.2, 15 + k, 2, 1, M.metal[3]); g.rect(9, 17, 1, 7, M.metal[2]); crate(g, 8 + (v & 1), 12, 4); barrel(g, 13, 4); crate(g, 13, 8, 4);
      },
      7(g, { R, v }) { // a concrete quay, containers, a gantry crane
        g.rect(0, -2, 24, 12, (i, j) => (j < 3 ? M.concrete[1] : j === 3 ? M.concrete[4] : (i + j) % 9 ? M.concrete[3] : M.concrete[2])); const C = [R, five('#6e2a12', '#94401c', '#bc5626', '#d87a3e', '#f0a066'), M.white, five('#1d4a38', '#2b6a50', '#3c8c6a', '#5aac88', '#86ccaa')];
        for (const [x, y, k] of [[1, 5, 0], [10, 5, 1], [1, 10, 2], [10, 10, 3], [5, 15, (v + 1) % 4]]) g.rect(x, y, 8, 5, (i, j) => C[(k + v) % 4][j === 4 ? 4 : i % 2 ? 2 : 3]);
        const Y = five('#7a5208', '#a87410', '#d69a1c', '#f0bc3a', '#ffdc78'); for (const x of [3, 20]) g.rect(x, 3, 1, 23, Y[2]); g.rect(0, 25, 24, 2, (i, j) => Y[j ? 4 : 1]); g.rect(12, 21, 5, 4, Y[3]); g.rect(14, 18, 1, 3, M.metal[1]);
      },
    },
    mine: {
      6(g, { R }) { // the winding tower over the shaft and its engine house
        for (let k = 0; k < 8; k++) for (let x = k; x < 24 - k; x++) g.set(x, k, M.dark[g.rnd(x >> 1, k >> 1) < 0.3 ? 3 : x < 12 ? 2 : 1]); wall(g, 13, 0, 10, 10, 'brick', { base: 1 }); win(g, 16, 4, 3, 3, { sill: M.marble, frame: null }); slope(g, 13, 10, 10, 5, slate(R), { kind: 'slate' }); chimney(g, 19, 14, 9, M.brick);
        g.rect(3, 0, 6, 7, K.HOLE); for (let k = 0; k < 24; k++) { g.set(2 + k * 0.12, k, M.metal[3]); g.set(9 - k * 0.12, k, M.metal[1]); if (k % 6 === 5) g.rect(3, k, 6, 1, M.metal[2]); } g.rect(3, 23, 6, 1, M.metal[3]); disc(g, 6, 26, 3.4, 3.4, (x, y, d) => (d > 0.55 ? M.metal[1] : Math.abs(x) < 0.2 || Math.abs(y) < 0.2 ? M.metal[3] : null)); g.rect(6, 8, 1, 15, M.sand[3]); g.rect(9, 0, 5, 3, (i, j) => (j === 2 ? M.dark[4] : M.metal[1])); flag(g, 1, 22, 7, R, 4);
      },
    },
    market: {
      6(g, { R, v }) { // a market hall of iron and glass
        wall(g, 1, 0, 30, 9, 'brick', { base: 1 }); for (let x = 3; x < 30; x += 7) { g.rect(x, 0, 5, 7, (i, j) => (j === 6 ? M.marble[4] : j > 3 ? PANE[1] : PANE[0])); g.rect(x, 0, 5, 3, (i) => rgb(['#d8443a', '#e8c43a', '#8ab83a', '#e88a3a'][(i + x + v) % 4])); awning(g, x - 1, 7, 7, R, 2); }
        for (let k = 0; k < 13; k++) { const half = Math.round(Math.sqrt(1 - (k / 13.5) ** 2) * 15); for (let i = -half; i < half; i++) g.set(16 + i, 9 + k, i === -half || i === half - 1 || (i + 60) % 6 === 0 || k % 6 === 5 ? R[i < 0 ? 4 : 2] : M.glass[(i + k * 2 + 60) % 13 < 3 ? 4 : i < 0 ? 3 : 2]); } g.rect(12, 21, 8, 2, R[4]);
      },
      7(g, { R, v }) { // a supermarket with its car park
        g.rect(0, 0, 32, 7, (i, j) => (j === 6 ? M.concrete[1] : i % 6 === 0 && j < 5 ? M.white[4] : M.dark[2])); K.drawThing(g, 'car', 7, 1, v); K.drawThing(g, 'car', 19, 1, v + 2); wall(g, 1, 7, 30, 14, 'white', { noEave: true }); glass(g, 3, 7, 18, 7, 6); g.rect(1, 15, 30, 5, (i, j) => R[j === 4 ? 4 : j ? 3 : 1]); for (let i = 0; i < 9; i++) g.rect(5 + i * 2, 16, 1, i % 3 ? 3 : 2, M.white[4]); disc(g, 26, 17.5, 1.8, 1.8, () => M.gold[4]); g.rect(24, 7, 5, 6, (i, j) => M.white[j % 2 ? 3 : 1]); flat(g, 1, 21, 30, 9, M.white, { floor: M.concrete }); for (const x of [6, 14]) g.rect(x, 24, 4, 3, (i, j) => M.metal[j === 2 ? 4 : 2]);
      },
    },
    barracks: {
      7(g, { R }) { // a base: concrete, camouflage, a radar
        wall(g, 1, 0, 30, 13, OLIVE, { tex: 'concrete', noEave: true }); for (let x = 3; x < 13; x += 4) { win(g, x, 8, 2, 2, { glass: 1, frame: null }); win(g, x, 3, 2, 2, { glass: 1, frame: null }); } g.rect(16, 0, 8, 9, (i, j) => OLIVE[j % 2 ? 1 : 2]); door(g, 26, 0, 3, 6, { frame: M.dark, R: OLIVE }); flat(g, 1, 13, 30, 10, OLIVE, { floor: OLIVE }); for (const [x, y] of [[4, 15], [12, 18], [22, 15]]) disc(g, x, y, 2.6, 1.4, () => OLIVE[1]);
        g.rect(26, 17, 1, 9, M.metal[2]); disc(g, 26, 27, 4, 3, (x, y, d) => (d > 0.7 ? M.metal[4] : M.metal[2])); g.rect(8, 18, 1, 12, M.metal[2]); g.rect(7, 26, 3, 1, M.metal[3]); flag(g, 1, 18, 13, R); for (let i = 0; i < 12; i++) g.rect(i + 2, 0, 1, 2 + (i % 3 === 1 ? 1 : 0), M.sand[i % 3 ? 2 : 1]);
      },
    },
    school: {
      7(g, { R }) { // bands of windows, a flagpole, a bright stripe
        wall(g, 1, 0, 22, 17, 'white', { noEave: true }); for (const y of [2, 10]) glass(g, 2, y, y > 5 ? 20 : 12, 5, 4); g.rect(1, 8, 22, 1, R[4]); g.rect(1, 7, 22, 1, R[2]); door(g, 17, 0, 4, 6, { frame: M.metal, R }); flat(g, 1, 17, 22, 7, M.white, { floor: M.concrete }); g.rect(4, 19, 5, 3, (i, j) => M.metal[j === 2 ? 4 : 2]); disc(g, 19, 20, 2.4, 2.4, (x, y, d) => (d > 0.6 ? M.metal[1] : M.white[4])); flag(g, 0, 0, 21, R); lawn(g, 0, -1, 24); bush(g, 13, 0, 3, '#f4d24a');
      },
    },
    shrine: {
      7(g, { R }) { // a chapel like a folded sheet of white concrete
        for (let k = 0; k < 20; k++) { const half = Math.round((1 - k / 20) * 7); for (let i = -half; i <= half; i++) g.set(8 + i, k, Math.abs(i) >= half - 1 ? M.white[i < 0 ? 4 : 2] : i === 0 ? M.gold[3] : k < 6 && Math.abs(i) < 2 ? K.HOLE : rgb(['#3a6ac8', '#e8b83a', '#c8443a', '#3a9a6a'][((i + 9) * 3 + (k >> 1)) % 4])); } g.rect(8, 20, 1, 4, M.gold[3]); g.rect(7, 22, 3, 1, M.gold[3]); bush(g, 0, 0, 3); bush(g, 13, 0, 3);
      },
    },
  };
}
