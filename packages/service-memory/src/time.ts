// @aura-source src/record.rs:L214-L230
// @aura-source src/record.rs:L327-L356
// @aura-source src/consequence.rs:L322-L327
// @aura-source src/recall.rs:L829-L832
// @aura-source src/graph.rs:L407-L412
export function unixSeconds(ms: number) {
  // Duration::as_secs_f64 adds the fractional part to whole seconds.
  // Dividing total milliseconds by 1000 can differ by one binary64 unit.
  const part = ms % 1000
  return (ms - part) / 1000 + part / 1000
}
