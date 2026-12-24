function dcg(grades: readonly number[]): number {
  return grades.reduce((sum, grade, index) => sum + (2 ** grade - 1) / Math.log2(index + 2), 0)
}

export function scoreTop3(
  ids: readonly string[],
  labels: { readonly direct: readonly string[]; readonly supporting: readonly string[] },
): { top1: number; recall: number; ndcg: number } {
  const { direct, supporting } = labels
  if (direct.length === 0) throw new Error("At least one direct answer is required")
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate result ID")

  const ideal = [...direct, ...supporting]
  if (new Set(ideal).size !== ideal.length) throw new Error("Each ID must have a single label")

  function grade(id: string): number {
    if (direct.includes(id)) return 2
    return supporting.includes(id) ? 1 : 0
  }

  const grades = ids.slice(0, 3).map(grade)
  return {
    top1: grades[0] === 2 ? 1 : 0,
    recall: grades.filter((value) => value > 0).length / ideal.length,
    ndcg: dcg(grades) / dcg(ideal.slice(0, 3).map(grade)),
  }
}
