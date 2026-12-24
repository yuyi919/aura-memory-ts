// @aura-source src/lexical.rs:L194-L196
// Adapted from Arm optimized-routines v23.01 under MIT, see ../THIRD-PARTY-NOTICES.md.
// math/logf.c       Copyright (c) 2017-2023, Arm Limited.
// math/logf_data.c  Copyright (c) 2017-2019, Arm Limited.

// Each pair holds 1/c and ln(c) for one interval center. Decimal constants
// round-trip to the original binary64 values in logf_data.c.
const centers: readonly (readonly [number, number])[] = [
  [1.398907162146528, -0.33569133332882284],
  [1.3403141896637998, -0.2929040563774074],
  [1.286432210124115, -0.2518726580937369],
  [1.2367150214269895, -0.21245868807117255],
  [1.1906977166711752, -0.17453945183745634],
  [1.1479821020556429, -0.1380057072319758],
  [1.1082251448272158, -0.10275976698545139],
  [1.0711297413057381, -0.06871392447020525],
  [1.036437278977283, -0.0357891387398228],
  [1.0, 0.0],
  [0.9492859795739057, 0.05204517742929496],
  [0.8951049428609004, 0.11081431298787942],
  [0.8476821620351103, 0.1652495223695143],
  [0.8050314851692001, 0.21687389031699977],
  [0.7664671008843108, 0.2659635028121397],
  [0.731428603316328, 0.3127556664073557],
]
const ln2 = 0.6931471805599453
const quartic = -0.25089342214237154
const cubic = 0.333456765744066
const quadratic = -0.4999997485802103

// Math.fround(Math.log(x)) can differ by one ULP from the Rust fixture's logf.
// @aura-source src/lexical.rs:L194-L196
export function idfLog(value: number): number {
  const bits = new DataView(new ArrayBuffer(4))
  bits.setFloat32(0, value)
  const input = bits.getUint32(0)
  // A stale index can make df exceed the supplied record count in local_stats.
  // The IDF argument may then be below 1, but is still a positive normal f32.
  if (input < 0x00800000 || input >= 0x7f800000) {
    throw new RangeError("IDF logarithm requires a positive normal f32 argument")
  }

  // x = 2^k * z. Shift the exponent boundary to OFF (0x3f330000 as f32)
  // and use the next four bits to select one of 16 intervals in [OFF, 2*OFF).
  const shifted = input - 0x3f330000
  const k = shifted >> 23
  const center = centers[(shifted >> 19) & 15]
  if (!center) throw new Error("Missing IDF logarithm interval")
  const [inverseCenter, logCenter] = center
  bits.setUint32(0, input - (shifted & 0xff800000))
  const z = bits.getFloat32(0)

  // ln(x) = k*ln(2) + ln(c) + ln(1 + r). Keep the polynomial in binary64
  // and preserve its evaluation order until the final rounding to f32.
  const r = z * inverseCenter - 1
  const base = logCenter + k * ln2
  const square = r * r
  const polynomial = quartic * square + (cubic * r + quadratic)
  return Math.fround(polynomial * square + (base + r))
}
