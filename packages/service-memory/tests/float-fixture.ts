export function readF32(hex: string) {
  if (!/^[a-f0-9]{8}$/u.test(hex)) throw new Error("Invalid f32 fixture")
  const bits = new DataView(new ArrayBuffer(4))
  bits.setUint32(0, Number.parseInt(hex, 16))
  return bits.getFloat32(0)
}

export function f32Hex(value: number) {
  if (!Object.is(Math.fround(value), value)) throw new Error("Expected f32 result")
  const bits = new DataView(new ArrayBuffer(4))
  bits.setFloat32(0, value)
  return bits.getUint32(0).toString(16).padStart(8, "0")
}
