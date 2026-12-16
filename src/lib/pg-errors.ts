/** Drizzle/pg unique ihlalini (23505) tanır; isteğe bağlı kısıt/indeks adı içerir mi diye bakar. */
export function isUniqueViolation(error: unknown, constraintIncludes?: string): boolean {
  const e = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } } | null;
  const code = e?.code ?? e?.cause?.code;
  if (code !== "23505") return false;
  if (!constraintIncludes) return true;
  const constraint = e?.constraint ?? e?.cause?.constraint ?? "";
  return constraint.includes(constraintIncludes);
}
