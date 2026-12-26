// @aura-source src/salience.rs:L230-L240
// @aura-source src/salience.rs:L258-L263
// Adapted from Arm optimized-routines v23.01 under MIT, see ../THIRD-PARTY-NOTICES.md.
// math/log2f.c, log2f_data.c, exp2f_data.c  Copyright (c) 2017-2018, Arm Limited.
// math/powf.c, powf_log2_data.c             Copyright (c) 2017-2019, Arm Limited.

// Both log2 polynomials use the same pairs of 1/c and log2(c). Decimal
// constants round-trip to the original binary64 values with POWF_SCALE = 1.
const centers: readonly (readonly [number, number])[] = [
  [1.398907162146528, -0.48430022186289673],
  [1.3403141896637998, -0.42257122959194704],
  [1.286432210124115, -0.3633754347673556],
  [1.2367150214269895, -0.30651309567405577],
  [1.1906977166711752, -0.25180720160537634],
  [1.1479821020556429, -0.19910014943794563],
  [1.1082251448272158, -0.14825100623281615],
  [1.0711297413057381, -0.09913323807318392],
  [1.036437278977283, -0.051632812977629436],
  [1, 0],
  [0.9492859795739057, 0.07508531937943004],
  [0.8951049428609004, 0.15987125980713107],
  [0.8476821620351103, 0.2384046664317681],
  [0.8050314851692001, 0.31288288605863257],
  [0.7664671008843108, 0.38370422656453185],
  [0.731428603316328, 0.451211048935815],
]

// 2^(i/32), with the exponent adjustment in exp2f_data.c undone.
const powers: readonly number[] = [
  1, 1.0218971486541166, 1.0442737824274138, 1.0671404006768237, 1.0905077326652577,
  1.1143867425958924, 1.1387886347566916, 1.1637248587775775, 1.189207115002721, 1.215247359980469,
  1.241857812073484, 1.2690509571917332, 1.2968395546510096, 1.3252366431597413, 1.3542555469368927,
  1.383909881963832, 1.4142135623730951, 1.4451808069770467, 1.4768261459394993, 1.5091644275934228,
  1.5422108254079407, 1.5759808451078865, 1.6104903319492543, 1.645755478153965, 1.681792830507429,
  1.718619298122478, 1.7562521603732995, 1.7947090750031072, 1.8340080864093424, 1.8741676341103,
  1.9152065613971474, 1.9571441241754002,
]

const bits = new DataView(new ArrayBuffer(8))

// x = 2^k * z, with z in one of 16 intervals starting at 0x3f330000 as f32.
// Return r and base such that log2(x) = log2(1 + r) + base.
function reduceLog2(x: number) {
  bits.setFloat32(0, x)
  let input = bits.getUint32(0)
  if (input === 0 || input >= 0x7f800000) {
    throw new RangeError("Salience logarithm requires a positive finite f32 argument")
  }
  if (input < 0x00800000) {
    // Normalize subnormals and account for the extra 23 exponent steps.
    bits.setFloat32(0, bits.getFloat32(0) * 2 ** 23)
    input = bits.getUint32(0) - (23 << 23)
  }
  const shifted = input - 0x3f330000
  const k = shifted >> 23
  const center = centers[(shifted >> 19) & 15]
  if (!center) throw new Error("Missing salience logarithm interval")
  const [inverseCenter, logCenter] = center
  bits.setUint32(0, input - (shifted & 0xff800000))
  return { z: bits.getFloat32(0), inverseCenter, base: logCenter + k }
}

// Math.fround(Math.log2(x)) differs by one ULP at x = Math.fround(2 / 3).
// @aura-source src/salience.rs:L230-L240
export function log2f(x: number): number {
  const { z, inverseCenter, base } = reduceLog2(x)
  const r = z * inverseCenter - 1
  const square = r * r
  const high = -0.36051725506874704 * square + (0.4811247078767291 * r - 0.7213476299867769)
  return Math.fround(high * square + (1.4426950186867042 * r + base))
}

const implicitBit = 1n << 52n

// Only normal binary64 operands occur in these polynomials, even for subnormal f32 inputs.
function decompose(x: number) {
  bits.setFloat64(0, x)
  const magnitude = implicitBit | (bits.getBigUint64(0) & (implicitBit - 1n))
  return {
    coefficient: x < 0 ? -magnitude : magnitude,
    exponent: ((bits.getUint32(0) >>> 20) & 0x7ff) - 1075,
  }
}

// @aura-issue UP-010 (docs/references/upstream-issues.md#up-010)
function fused(x: number, y: number, addend: number) {
  if (x === 0 || y === 0 || addend === 0) return x * y + addend
  const a = decompose(x)
  const b = decompose(y)
  const c = decompose(addend)
  const productExponent = a.exponent + b.exponent
  const common = Math.min(productExponent, c.exponent)
  const product = (a.coefficient * b.coefficient) << BigInt(productExponent - common)
  const offset = c.coefficient << BigInt(c.exponent - common)
  return Number(product + offset) * 2 ** common
}

// Positive product and reciprocal count only. Keep the fifth-order log2
// in binary64 until the exp2 result is ready to round to f32.
// @aura-source src/salience.rs:L258-L263
export function powf(x: number, exponent: number): number {
  if (x > 1 || !(exponent > 0 && exponent <= 1)) {
    throw new RangeError("Salience power requires a product and exponent in (0, 1]")
  }
  const { z: reduced, inverseCenter, base } = reduceLog2(x)
  const r = fused(reduced, inverseCenter, -1)
  const square = r * r
  const high = fused(0.288457581109214, r, -0.36092606229713164)
  const middle = fused(0.480898481472577, r, -0.7213474675006291)
  const low = fused(1.4426950408774342, r, base)
  const log = fused(high, square * square, fused(middle, square, low))

  // Adding the shift rounds to the nearest 1/32 with ties to even.
  const scaled = exponent * log
  const shift = 1.5 * 2 ** 47
  const nearest = scaled + shift - shift
  const fraction = powers[(nearest * 32) & 31]
  if (fraction === undefined) throw new Error("Missing salience power interval")
  bits.setFloat64(0, fraction)
  bits.setUint32(0, bits.getUint32(0) + (Math.floor(nearest) << 20))
  const scale = bits.getFloat64(0)
  const z = scaled - nearest
  const polynomial = fused(
    fused(0.05550361559341535, z, 0.2402284522445722),
    z * z,
    fused(0.6931471806916203, z, 1),
  )
  return Math.fround(polynomial * scale)
}
