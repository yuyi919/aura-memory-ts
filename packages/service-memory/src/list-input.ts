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

// @aura-source src/insights.rs:L34-L65
export function dataFields(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Expected record data")
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== null && prototype !== Object.prototype)
    throw new TypeError("Expected plain data")
  const out: Record<string, unknown> = {}
  Object.setPrototypeOf(out, null)
  for (const key of Reflect.ownKeys(value)) {
    const item = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== "string" || !item?.enumerable || !Object.hasOwn(item, "value"))
      throw new TypeError("Expected own data fields")
    // A decoder copying an own field onto {} must not dispatch an inherited setter.
    if (Object.getOwnPropertyDescriptor(Object.prototype, key)?.set)
      throw new TypeError("Unsafe host field assignment")
    out[key] = item.value
  }
  return out
}

export function ownField<T extends object, K extends keyof T>(row: T, key: K): T[K] | undefined {
  return Object.hasOwn(row, key) ? row[key] : undefined
}
