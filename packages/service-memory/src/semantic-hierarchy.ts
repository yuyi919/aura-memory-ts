// @aura-source src/semantic/concepts.rs:L16-L44
import { lowercase } from "./lexical.ts"
import { dataList } from "./list-input.ts"
import { defaultConceptChains } from "./semantic-chains.ts"
import { expandWords, member, textOf } from "./semantic-words.ts"

type Connections = { readonly parents: Set<string>; readonly children: Set<string> }
type Direction = keyof Connections

function checkDepth(depth: number) {
  if (!Number.isSafeInteger(depth) || depth < 0) throw new RangeError("Invalid concept depth")
}

export class ConceptHierarchy {
  readonly #nodes = new Map<string, Connections>()

  constructor(chains: readonly (readonly string[])[] = defaultConceptChains()) {
    for (const chain of dataList(chains)) this.#register(chain)
  }

  #node(key: string) {
    let node = this.#nodes.get(key)
    if (!node) {
      node = { parents: new Set(), children: new Set() }
      this.#nodes.set(key, node)
    }
    return node
  }

  // @aura-source src/semantic/concepts.rs:L139-L171
  #register(chain: unknown) {
    const keys = dataList(chain).map(member)
    let child: string | undefined
    for (const parent of keys) {
      if (child !== undefined) {
        this.#node(child).parents.add(parent)
        this.#node(parent).children.add(child)
      }
      child = parent
    }
  }

  addChain(chain: readonly string[]) {
    this.#register(chain)
  }

  addRelation(child: string, parent: string) {
    this.#register([child, parent])
  }

  // @aura-source src/semantic/concepts.rs:L173-L187
  getParents(word: string): readonly string[] {
    return [...(this.#nodes.get(lowercase(textOf(word)))?.parents ?? [])]
  }

  getChildren(word: string): readonly string[] {
    return [...(this.#nodes.get(lowercase(textOf(word)))?.children ?? [])]
  }

  // @aura-source src/semantic/concepts.rs:L217-L261
  #walk(root: string, direction: Direction, limit: number) {
    const start = this.#nodes.get(root)
    if (!start || limit === 0) return []
    const stack = [start[direction].values()]
    const expanded = new Map([[root, 0]])
    // @aura-issue UP-034 (docs/references/upstream-issues.md#up-034)
    const order = new Set<string>()
    let shortcut = false
    while (stack.length) {
      const step = stack.at(-1)?.next()
      if (!step || step.done) {
        stack.pop()
        continue
      }
      const word = step.value
      const depth = stack.length
      const previous = expanded.get(word)
      if (previous !== undefined) {
        if (depth < previous) shortcut = true
        continue
      }
      order.add(word)
      if (depth === limit) continue
      const node = this.#nodes.get(word)
      if (node) {
        expanded.set(word, depth)
        stack.push(node[direction].values())
      }
    }

    // @aura-issue UP-035 (docs/references/upstream-issues.md#up-035)
    if (shortcut) {
      // Map iteration visits appended nodes in breadth-first order.
      const queue = new Map([[root, 0]])
      for (const [key, distance] of queue) {
        if (distance === limit) break
        for (const word of this.#nodes.get(key)?.[direction] ?? []) {
          if (queue.has(word)) continue
          queue.set(word, distance + 1)
          order.add(word)
        }
      }
    }
    return [...order]
  }

  // @aura-source src/semantic/concepts.rs:L189-L215
  getAncestors(word: string, maxDepth: number): readonly string[] {
    checkDepth(maxDepth)
    return this.#walk(lowercase(textOf(word)), "parents", maxDepth)
  }

  getDescendants(word: string, maxDepth: number): readonly string[] {
    checkDepth(maxDepth)
    return this.#walk(lowercase(textOf(word)), "children", maxDepth)
  }

  // @aura-source src/semantic/concepts.rs:L263-L303
  expandUpward(text: string, maxDepth: number) {
    checkDepth(maxDepth)
    if (maxDepth === 0) return expandWords(text)
    return expandWords(text, (key) => this.#walk(key, "parents", maxDepth))
  }

  expandDownward(text: string, maxDepth: number) {
    checkDepth(maxDepth)
    if (maxDepth === 0) return expandWords(text)
    return expandWords(text, (key) => this.#walk(key, "children", maxDepth))
  }

  // @aura-source src/semantic/concepts.rs:L305-L316
  isA(child: string, parent: string, maxDepth: number) {
    checkDepth(maxDepth)
    const a = lowercase(textOf(child))
    const b = lowercase(textOf(parent))
    return a === b || this.#walk(a, "parents", maxDepth).includes(b)
  }

  // @aura-source src/semantic/concepts.rs:L318-L326
  get size() {
    return this.#nodes.size
  }

  isEmpty() {
    return this.size === 0
  }
}
