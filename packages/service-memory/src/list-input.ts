// @aura-source src/concept.rs:L182-L215
// @aura-source src/semantic/synonym.rs:L156-L168
function listLength(rows: readonly unknown[]): number {
  const length = rows.length
  if (!Number.isInteger(length) || length < 0 || length > 0xffff_ffff)
    throw new TypeError("Invalid array length")
  return length
}

export function dataList(rows: unknown) {
  if (!Array.isArray(rows)) throw new TypeError("Expected an array")
  const length = listLength(rows)
  const result: unknown[] = []
  for (let i = 0; i < length; i++) {
    const item = Object.getOwnPropertyDescriptor(rows, i)
    if (!item || !Object.hasOwn(item, "value")) throw new TypeError("Expected list data")
    result.push(item.value)
  }
  return result
}

export function captureList<T>(rows: unknown, copy: (item: unknown) => T) {
  if (!Array.isArray(rows)) throw new TypeError("Expected an array")
  const length = listLength(rows)
  const result: T[] = []
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(rows, i)) throw new TypeError("Missing array entry")
    result.push(copy(rows[i]))
  }
  return result
}
