// @aura-source src/salience.rs:L258-L263
// @aura-source src/belief.rs:L282-L284
const bits = new DataView(new ArrayBuffer(8))
const implicitBit = 1n << 52n

// Both polynomials keep nonzero operands in the normal binary64 range.
function decompose(x: number) {
  bits.setFloat64(0, x)
  const magnitude = implicitBit | (bits.getBigUint64(0) & (implicitBit - 1n))
  return {
    coefficient: x < 0 ? -magnitude : magnitude,
    exponent: ((bits.getUint32(0) >>> 20) & 0x7ff) - 1075,
  }
}

// Align the exact product and addend before the sole rounding to binary64.
export function fused(x: number, y: number, addend: number) {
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
