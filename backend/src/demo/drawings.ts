import { Canvas, dither, noise } from './canvas.js'

/** The example pictures. All are drawn by the functions below, none is copied from anywhere. */

function harbourAtDusk(): Canvas {
  const canvas = new Canvas(96, 64, 0)
  const sky = [0x2b1b4d, 0x5b2a6e, 0x9c3a72, 0xd9586a, 0xf58b5c, 0xfcc46b]
  const sea = [0xf0a35f, 0xb8507a, 0x5f2f78, 0x2c1e52, 0x1a1438]
  canvas.shade((x, y) => (y < 40 ? dither(sky, y / 39, x, y) : dither(sea, (y - 40) / 23, x, y)))
  canvas.ellipse(66, 36, 9, 9, 0xfff0b0)
  canvas.shade((x, y) => (y >= 40 ? dither(sea, (y - 40) / 23, x, y) : null))
  canvas.shade((x, y) => {
    const width = 9 - Math.abs(y - 46) * 0.4
    return y >= 40 && y < 60 && Math.abs(x - 66) < width && noise(x >> 2, y) > 0.45 ? 0xffd98a : null
  })
  canvas.shade((x, y) => (y < 40 && y > 35 - 4 * Math.sin(x / 9) - 3 * Math.sin(x / 4) && x < 44 ? 0x3a1f55 : null))
  // Two boats
  const boat = { h: 0x22143d, s: 0xffe9c9, t: 0xe8b48f, m: 0x4a2b52 }
  canvas.sprite(20, 28, boat, [
    '........m.........',
    '.......sm.........',
    '......ssmt........',
    '......ssmtt.......',
    '.....sssmttt......',
    '....ssssmttt......',
    '....ssssmtttt.....',
    '...sssssmttttt....',
    '..ssssssmttttt....',
    '..ssssssmtttttt...',
    '.sssssssmttttttt..',
    '........m.........',
    'hhhhhhhhhhhhhhhhhh',
    '.hhhhhhhhhhhhhhhh.',
    '..hhhhhhhhhhhhhh..',
  ])
  canvas.sprite(78, 34, boat, ['...m...', '..sm...', '..smt..', '.ssmtt.', '...m...', 'hhhhhhh', '.hhhhh.'])
  return canvas
}

function ringedPlanet(): Canvas {
  const canvas = new Canvas(64, 64, 0x0b0d24)
  canvas.shade((x, y) => (noise(x, y) > 0.975 ? (noise(y, x) > 0.5 ? 0xffffff : 0x7f8cc9) : null))
  const surface = [0xffe3b3, 0xf6b26b, 0xd9793d, 0x9c4a3c, 0x4c2a4a, 0x231a3d]
  const ringAt = (x: number, y: number) => {
    const [dx, dy] = [x - 32, y - 32]
    return Math.hypot((dx * 0.94 + dy * 0.34) / 29, (dy * 0.94 - dx * 0.34) / 7)
  }
  const ring = (x: number, y: number) => {
    const distance = ringAt(x, y)
    if (distance > 1 || distance < 0.68) return null
    return distance > 0.9 ? 0xb9a7d6 : distance > 0.83 ? 0x6f5f99 : 0xe6dcf5
  }
  canvas.shade(ring)
  canvas.shade((x, y) => {
    const [dx, dy] = [(x - 32) / 17, (y - 32) / 17]
    if (dx * dx + dy * dy > 1) return null
    const band = Math.sin(y * 0.9 + x * 0.25) * 0.1
    return dither(surface, 0.42 + dx * 0.38 + dy * 0.42 + band, x, y)
  })
  // The front half of the ring lies over the planet.
  canvas.shade((x, y) => ((y - 32) * 0.94 - (x - 32) * 0.34 > 0 ? ring(x, y) : null))
  return canvas
}

function cityAtNight(): Canvas {
  const canvas = new Canvas(128, 72, 0)
  canvas.shade((x, y) => dither([0x0a1033, 0x1b1f56, 0x43307a, 0x8a4488], y / 60, x, y))
  canvas.shade((x, y) => (y < 36 && noise(x, y) > 0.985 ? 0xcfd8ff : null))
  canvas.ellipse(104, 14, 8, 8, 0xfdf3c4)
  canvas.ellipse(100, 12, 7, 7, 0x141a48)
  const row = (seed: number, tallest: number, wall: number, light: number, chance: number) => {
    for (let x = -4, i = 0; x < 128; i++) {
      const width = 8 + Math.floor(noise(i, seed) * 9)
      const top = 72 - Math.floor(tallest * (0.45 + 0.55 * noise(i * 3, seed)))
      canvas.rect(x, top, width, 72 - top, wall)
      for (let wy = top + 2; wy < 70; wy += 3) {
        for (let wx = x + 1; wx < x + width - 2; wx += 3) {
          if (noise(wx + seed, wy) < chance) canvas.rect(wx, wy, 2, 1, light)
        }
      }
      if (noise(i, seed + 7) > 0.6) canvas.rect(x + (width >> 1), top - 5, 1, 5, wall)
      x += width + (noise(i, seed + 2) > 0.7 ? 2 : 0)
    }
  }
  row(1, 52, 0x2a2560, 0x6f62a8, 0.35)
  row(5, 38, 0x171640, 0xf2b84b, 0.42)
  row(9, 20, 0x0a0a22, 0xffe28a, 0.5)
  return canvas
}

function mountainLake(): Canvas {
  const canvas = new Canvas(128, 80, 0)
  const horizon = 48
  const skyline = (x: number, offset: number) =>
    Math.sin(x / 13 + offset) * 7 + Math.sin(x / 5.3 + offset * 2) * 3 + Math.sin(x / 2.1 + offset) * 1.2
  const land = (x: number, y: number): number => {
    const [far, near] = [20 + skyline(x, 1), 32 + skyline(x, 4) * 0.7]
    if (y > 41 + noise(x) * 3 + Math.sin(x / 7) * 2) return x % 3 === 0 ? 0x1d4a3a : 0x2a6148
    if (y > near) return dither([0x5f8fa3, 0x3e6b86], (y - near) / 12, x, y)
    if (y > far) return y < far + 5 + noise(x, 3) * 4 ? 0xf7fbff : dither([0xa9c0d6, 0x7f9fbd], (y - far) / 16, x, y)
    return dither([0x7ec8f2, 0xb5e2f7, 0xfdf1d4], y / 34, x, y)
  }
  canvas.shade((x, y) => (y < horizon ? land(x, y) : null))
  canvas.shade((x, y) => {
    if (y < horizon) return null
    if (noise(x >> 3, y) > 0.86) return 0xd8f0fa
    const mirrored = land(
      Math.min(127, x + Math.round(Math.sin(y * 1.7) * 1.2)),
      horizon - 1 - Math.floor((y - horizon) * 1.4),
    )
    return ((mirrored >> 1) & 0x7f7f7f) + 0x1c3a52
  })
  return canvas
}

function mandelbrot(): Canvas {
  const canvas = new Canvas(128, 128, 0)
  const colors = [0x0b1437, 0x1f3a93, 0x2e86c1, 0x48c9b0, 0xf9e79f, 0xf39c12, 0xc0392b, 0x641e16]
  canvas.shade((px, py) => {
    const [cx, cy] = [(px - 88) / 48, (py - 63.5) / 48]
    let [x, y, steps] = [0, 0, 0]
    while (x * x + y * y < 16 && steps < 60) {
      ;[x, y] = [x * x - y * y + cx, 2 * x * y + cy]
      steps++
    }
    return steps === 60 ? 0x05060f : dither(colors, Math.sqrt(steps / 60) * 1.1, px, py)
  })
  return canvas
}

function quilt(): Canvas {
  const canvas = new Canvas(48, 48, 0xf4ead7)
  const colors = [0xd1495b, 0xedae49, 0x00798c, 0x30638e, 0x003d5b]
  canvas.shade((x, y) => {
    const [cx, cy] = [Math.min(x % 24, 23 - (x % 24)), Math.min(y % 24, 23 - (y % 24))]
    const ring = cx + cy
    if (cx === 0 || cy === 0) return 0x003d5b
    if (ring % 5 === 0 || Math.abs(cx - cy) < 2) return colors[Math.floor(ring / 5)]!
    return (cx * cy) % 7 === 0 ? 0xedae49 : null
  })
  return canvas
}

function rainbowOverTheField(): Canvas {
  const canvas = new Canvas(80, 48, 0)
  canvas.shade((x, y) => dither([0x6bb9f0, 0xa9dcf7, 0xdff4fb], y / 40, x, y))
  const colors = [0xe6443f, 0xf58a2c, 0xf9d342, 0x58b368, 0x3b8fd9, 0x7a55b8]
  canvas.shade((x, y) => colors[Math.floor((37 - Math.hypot(x - 40, y - 42)) / 2)] ?? null)
  for (const [cx, cy] of [
    [9, 31],
    [70, 32],
  ] as const) {
    canvas.ellipse(cx, cy, 8, 4, 0xffffff)
    canvas.ellipse(cx - 3, cy - 3, 4, 4, 0xffffff)
    canvas.ellipse(cx + 3, cy - 4, 5, 5, 0xffffff)
    canvas.ellipse(cx, cy + 3, 6, 1, 0xd3e6f2)
  }
  canvas.shade((x, y) => (y > 38 + Math.sin(x / 11) * 2 ? dither([0x9bd15b, 0x4e9f3d], (y - 38) / 9, x, y) : null))
  for (let i = 0; i < 26; i++) {
    const [x, y] = [Math.floor(noise(i) * 80), 41 + Math.floor(noise(i, 2) * 6)]
    canvas.set(x, y, [0xff5d73, 0xffffff, 0xffe14d][i % 3]!)
  }
  return canvas
}

function lighthouse(): Canvas {
  const canvas = new Canvas(64, 64, 0)
  canvas.shade((x, y) => dither([0x10243f, 0x1f4568, 0x3f7a94], y / 48, x, y))
  canvas.shade((x, y) => {
    const [dx, dy] = [x - 40, y - 14]
    return Math.abs(dx) > 4 && Math.abs(dy + dx * 0.12) < Math.abs(dx) * 0.16 && (x + y) % 2 === 0 ? 0xf7e9a0 : null
  })
  canvas.shade((x, y) => (y >= 46 ? dither([0x2c6e8f, 0x17405f, 0x0d2740], (y - 46) / 17, x, y) : null))
  canvas.shade((x, y) => (y >= 47 && noise(x >> 2, y) > 0.88 ? 0x9fd3e6 : null))
  canvas.shade((x, y) =>
    y > 44 && y > 62 - (x - 18) * 0.7 + noise(x) * 2 ? (noise(x, y) > 0.7 ? 0x5b5f6b : 0x3d404c) : null,
  )
  for (let y = 19; y < 48; y++) {
    const half = 4 + Math.floor((y - 19) / 9)
    const stripe = Math.floor((y - 19) / 6) % 2 === 0
    canvas.rect(40 - half, y, half * 2 + 1, 1, stripe ? 0xd8413f : 0xf6f2ea)
    canvas.rect(40 + half - 2, y, 3, 1, stripe ? 0x9c2b35 : 0xc9c6cf)
  }
  canvas.rect(34, 17, 13, 2, 0x20232e)
  canvas.rect(37, 11, 7, 6, 0xfff6bf)
  canvas.rect(40, 11, 1, 6, 0xffd34d)
  canvas.rect(36, 9, 9, 2, 0xd8413f)
  canvas.rect(38, 7, 5, 2, 0xd8413f)
  canvas.rect(40, 4, 1, 3, 0x20232e)
  canvas.rect(39, 42, 3, 6, 0x20232e)
  return canvas
}

function toadstool(): Canvas {
  const canvas = new Canvas(16, 16, 0xcfeec4)
  canvas.sprite(0, 1, { k: 0x3b1a24, r: 0xe03c3c, d: 0xa82438, w: 0xffffff, s: 0xf6e3c5, t: 0xd9b98f, g: 0x5aa65a }, [
    '.....kkkkkk.....',
    '...kkrrrrrrkk...',
    '..krrrwwrrrrrk..',
    '.krrrwwwwrrrrrk.',
    '.krrrwwwwrrwwrk.',
    'kwwrrrwwrrwwwwdk',
    'kwwwrrrrrrwwwwdk',
    'krwwrrwwrrrwwddk',
    'krrrrwwwwrrrdddk',
    '.kkkkkkkkkkkkkk.',
    '....kssssstk....',
    '....kskskstk....',
    '....kssssstk....',
    '....kssssttk....',
    'ggggkkkkkkkkgggg',
  ])
  canvas.rect(0, 15, 16, 1, 0x5aa65a)
  return canvas
}

function cactus(): Canvas {
  const canvas = new Canvas(16, 16, 0xfde8c8)
  canvas.sprite(0, 0, { k: 0x1f3d2b, g: 0x4caf50, l: 0x8bdc7c, p: 0xc8643c, d: 0x8f3f2a, f: 0xf25c8a, y: 0xffd84d }, [
    '......fyf.......',
    '......kfk.......',
    '.....kglgk......',
    '.....kglgk..kk..',
    '..kk.kglgk.kglk.',
    '.kglkkglgk.kglk.',
    '.kglkkglgkkkglk.',
    '.kgggkglgkgggk..',
    '..kkgggglgkkk...',
    '....kkglgk......',
    '.....kglgk......',
    '...pppppppppp...',
    '...pdddddddpp...',
    '....pppppppd....',
    '....ppppppdd....',
    '.....ppppdd.....',
  ])
  return canvas
}

function strawberry(): Canvas {
  const canvas = new Canvas(16, 16, 0xfff4f4)
  canvas.sprite(1, 0, { g: 0x3f9b4b, l: 0x79cf6a, r: 0xe5304b, d: 0xad1a3c, h: 0xff8a93, y: 0xffe08a }, [
    '......g.......',
    '......gg......',
    '..lgg.gg.ggl..',
    '...lggggggl...',
    '..rrglgglgrr..',
    '.rhhrrggrrrrd.',
    '.rhyrrrrryrrd.',
    'rrrrrryrrrrrdd',
    'rryrrrrrrryrdd',
    '.rrrryrrrrrrd.',
    '.rrrrrrryrrdd.',
    '..ryrrrrrrdd..',
    '...rrryrrdd...',
    '....rrrrdd....',
    '.....rrdd.....',
    '......dd......',
  ])
  return canvas
}

function potion(): Canvas {
  const canvas = new Canvas(16, 16, 0x2a2140)
  canvas.sprite(1, 0, { o: 0xd6e6f5, c: 0xa8703f, p: 0xb14be0, q: 0x7a2bb0, h: 0xf0b8ff, g: 0x5b5480 }, [
    '.....cccc.....',
    '.....cccc.....',
    '....oooooo....',
    '.....oggo.....',
    '.....oggo.....',
    '.....oggo.....',
    '....oggggo....',
    '...oggggggo...',
    '..oppppppppo..',
    '.ophhpppppqqo.',
    '.ophppphppqqo.',
    '.oppppppppqqo.',
    '.opphppppqqqo.',
    '..opppppqqqo..',
    '...oqqqqqqo...',
    '....oooooo....',
  ])
  return canvas
}

function sleepingCat(): Canvas {
  const canvas = new Canvas(24, 20, 0xe9dff5)
  canvas.rect(0, 16, 24, 4, 0x8a5a44)
  canvas.rect(0, 16, 24, 1, 0xb07a5c)
  canvas.sprite(1, 4, { k: 0x33202b, o: 0xf39b3a, s: 0xc96f22, w: 0xfff3e2, p: 0xf58ca0 }, [
    '..k...k...............',
    '.kok.kok....kkkkkk....',
    '.koooook..kkoosooskk..',
    'kosososookoooosoosook.',
    'koooooooookooosoosoook',
    'kokkokkoookooooooooook',
    'kwwpwwwookooooooooosok',
    '.kwwwwookooooooooosook',
    '..kkkkkoooooooooosoook',
    '...kwwwkkkooookkkkoook',
    '...kwwwwwkkkkkooooook.',
    '....kkkkk....kkkkkkk..',
  ])
  return canvas
}

function goldfish(): Canvas {
  const canvas = new Canvas(32, 24, 0)
  canvas.shade((x, y) => dither([0x8fe3f0, 0x3fb3d9, 0x1f7fb8], y / 23, x, y))
  canvas.sprite(6, 7, { o: 0xff9a2e, d: 0xe0641c, l: 0xffd27a, w: 0xffffff, k: 0x1b1b2f }, [
    '.........ddd........',
    '........ddddd.....dd',
    '.....oooooooo....ddd',
    '...ooooooooooo..dddo',
    '..owkooloolooooodddo',
    '.oowkoooloolooooodd.',
    '.ooooooloolooooooodo',
    '..lllooooooooooo.dddo',
    '...llllloooooo...ddd',
    '.....lllllll......dd',
    '.......dd...........',
  ])
  for (const [x, y] of [
    [3, 9],
    [4, 5],
    [2, 2],
  ] as const)
    canvas.sprite(x, y, { w: 0xe8fbff }, ['ww', 'ww'])
  canvas.rect(0, 22, 32, 2, 0xe8cf9a)
  for (const x of [27, 29]) for (let y = 13; y < 22; y++) canvas.set(x + (y % 4 < 2 ? 0 : 1), y, 0x2f9e5b)
  return canvas
}

function heart(): Canvas {
  const canvas = new Canvas(16, 16, 0xffe6ec)
  canvas.sprite(1, 2, { k: 0x5a1230, r: 0xf0325f, h: 0xffb3c6, d: 0xb81d4a }, [
    '..kkk....kkk..',
    '.krrrk..krrrk.',
    'krhhrrkkrrrrdk',
    'krhrrrrrrrrrdk',
    'krrrrrrrrrrrdk',
    'krrrrrrrrrrddk',
    '.krrrrrrrrrdk.',
    '..krrrrrrrdk..',
    '...krrrrrdk...',
    '....krrrdk....',
    '.....krdk.....',
    '......kk......',
  ])
  return canvas
}

function waterfall(): Canvas {
  const canvas = new Canvas(40, 96, 0)
  const water = { left: 13, right: 27, top: 18, pool: 76 }
  canvas.shade((x, y) => dither([0x8fd3f4, 0xc9ecf5, 0xfdf3d8], y / 24, x, y))
  // Rocks on both sides, with moss where they are flat
  canvas.shade((x, y) => {
    const edge = 15 + Math.sin(x / 5) * 2 + noise(x) * 2
    if (y < edge) return null
    const crack = noise(x >> 2, (y + (x >> 2) * 3) >> 3)
    if (y < edge + 3) return noise(x, y) > 0.4 ? 0x5fa84a : 0x3f7d3a
    return crack > 0.7 ? 0x4a4f63 : crack > 0.35 ? 0x5d637a : 0x3a3e50
  })
  canvas.shade((x, y) => {
    const { left, right, top, pool } = water
    const wobble = Math.round(Math.sin(y / 9) * 1.5)
    if (y < top || y >= pool || x < left + wobble || x > right + wobble) return null
    if (x === left + wobble || x === right + wobble) return 0x7cc4e8
    const strand = noise(x, (y + x * 5) >> 4)
    return strand > 0.66 ? 0xffffff : strand > 0.3 ? 0xc4e8f7 : 0x8fcdec
  })
  // The pool, with foam where the water comes down
  canvas.shade((x, y) => (y >= water.pool ? dither([0x4fa3c7, 0x2c7da3, 0x1b5878], (y - water.pool) / 19, x, y) : null))
  canvas.shade((x, y) => {
    const distance = ((x - 20) / 13) ** 2 + ((y - water.pool) / 5) ** 2
    return distance < 1 && noise(x, y) > distance * 0.9 ? 0xf4fcff : null
  })
  canvas.shade((x, y) => (y > water.pool + 5 && noise(x >> 2, y) > 0.84 ? 0xa5dcf0 : null))
  // Ferns hang into the picture from both sides
  for (const [x, y, side] of [
    [0, 30, 1],
    [39, 40, -1],
    [0, 56, 1],
    [39, 66, -1],
  ] as const) {
    for (let i = 0; i < 9; i++) {
      const drop = Math.floor((i * i) / 12)
      canvas.set(x + i * side, y + drop, 0x2f6b34)
      if (i % 2 === 0) canvas.rect(x + i * side, y + drop - 2, 1, 5, 0x57a345)
    }
  }
  return canvas
}

/** Very narrow, as a picture is allowed to be. */
function beanstalk(): Canvas {
  const canvas = new Canvas(12, 160, 0)
  canvas.shade((x, y) => dither([0x1d2b5e, 0x3f6fb5, 0x8fcdf0, 0xd9f2fb], y / 150, x, y))
  for (let i = 0; i < 12; i++) canvas.set(Math.floor(noise(i) * 12), Math.floor(noise(i, 1) * 30), 0xfff4c2)
  for (const y of [44, 71, 97]) {
    canvas.rect(y % 5, y, 7, 2, 0xffffff)
    canvas.rect((y % 5) + 1, y - 1, 4, 1, 0xffffff)
  }
  canvas.rect(0, 152, 12, 8, 0x6b4a2b)
  canvas.rect(0, 150, 12, 2, 0x57a345)
  const middle = (y: number) => 5 + Math.round(Math.sin(y / 8) * 2)
  for (let y = 12; y < 152; y++) {
    canvas.rect(middle(y), y, 2, 1, 0x2f7d3a)
    canvas.set(middle(y), y, 0x57b04a)
  }
  for (let y = 20; y < 146; y += 9) {
    const isLeft = y % 2 === 0
    const x = isLeft ? middle(y) - 3 : middle(y) + 2
    canvas.rect(x, y, 3, 2, 0x7ccf5b)
    canvas.rect(isLeft ? x : x + 1, y - 1, 2, 1, 0x57b04a)
  }
  canvas.sprite(2, 5, { p: 0xff7bac, w: 0xffffff, y: 0xffd34d }, [
    '..pp.pp.',
    '.ppwpwpp',
    '..pyyp..',
    '.ppwpwpp',
    '..pp.pp.',
  ])
  return canvas
}

function nightTrain(): Canvas {
  const canvas = new Canvas(200, 24, 0)
  canvas.shade((x, y) => dither([0x0d1030, 0x242a5c, 0x4a4580], y / 20, x, y))
  for (let i = 0; i < 40; i++) canvas.set(Math.floor(noise(i) * 200), Math.floor(noise(i, 1) * 9), 0xfff4c2)
  canvas.shade((x, y) => (y > 13 - Math.sin(x / 17) * 3 - Math.sin(x / 6) * 1.5 ? 0x1a1c3f : null))
  canvas.rect(0, 21, 200, 3, 0x15151f)
  for (let x = 0; x < 200; x += 4) canvas.rect(x, 21, 2, 1, 0x6b5a4a)
  for (let car = 0; car < 5; car++) {
    const left = 12 + car * 30
    canvas.rect(left, 9, 28, 10, car % 2 === 0 ? 0xb23a48 : 0x2f6f8f)
    canvas.rect(left, 9, 28, 1, 0xf2e3c6)
    canvas.rect(left + 28, 16, 2, 1, 0x05060f)
    for (let window = 0; window < 5; window++) canvas.rect(left + 2 + window * 5, 11, 4, 4, 0xffd98a)
    for (const wheel of [3, 7, 18, 22]) canvas.rect(left + wheel, 19, 3, 2, 0x05060f)
  }
  // The engine, with its light and some steam
  canvas.rect(162, 12, 22, 7, 0x2b2f3a)
  canvas.rect(162, 7, 8, 12, 0x3c4252)
  canvas.rect(164, 9, 4, 3, 0xffd98a)
  canvas.rect(178, 8, 3, 4, 0x2b2f3a)
  canvas.rect(184, 14, 1, 3, 0xfff0b0)
  for (const wheel of [164, 170, 177]) canvas.rect(wheel, 18, 4, 3, 0x05060f)
  canvas.shade((x, y) => (x > 184 && Math.abs(y - 15) < (x - 184) / 4 && (x + y) % 2 === 0 ? 0xfff0b0 : null))
  for (const [x, y, size] of [
    [172, 4, 4],
    [163, 2, 5],
    [152, 1, 4],
  ] as const) {
    canvas.ellipse(x, y, size, size / 2, 0xc3ccd6)
  }
  return canvas
}

/** Oldest first. */
export const DRAWINGS = [
  { name: 'Heart', author: 'mila', access: 'everyone', draw: heart },
  { name: 'Quilt', author: 'tara', access: 'owner', draw: quilt },
  { name: 'Potion', author: 'nikola', access: 'everyone', draw: potion },
  { name: 'Cactus', author: 'tara', access: 'everyone', draw: cactus },
  { name: 'Mandelbrot set', author: 'nikola', access: 'owner', draw: mandelbrot },
  { name: 'Strawberry', author: 'mila', access: 'invited', draw: strawberry },
  { name: 'Goldfish', author: 'mila', access: 'everyone', draw: goldfish },
  { name: 'Night train', author: 'nikola', access: 'everyone', draw: nightTrain },
  { name: 'City at night', author: 'nikola', access: 'everyone', draw: cityAtNight },
  { name: 'Toadstool', author: 'tara', access: 'everyone', draw: toadstool },
  { name: 'Rainbow over the field', author: 'tara', access: 'everyone', draw: rainbowOverTheField },
  { name: 'Lighthouse', author: 'mila', access: 'invited', draw: lighthouse },
  { name: 'Beanstalk', author: 'nikola', access: 'everyone', draw: beanstalk },
  { name: 'Ringed planet', author: 'nikola', access: 'owner', draw: ringedPlanet },
  { name: 'Waterfall', author: 'tara', access: 'everyone', draw: waterfall },
  { name: 'Sleeping cat', author: 'mila', access: 'everyone', draw: sleepingCat },
  { name: 'Mountain lake', author: 'tara', access: 'everyone', draw: mountainLake },
  { name: 'Harbour at dusk', author: 'mila', access: 'everyone', draw: harbourAtDusk },
] as const
