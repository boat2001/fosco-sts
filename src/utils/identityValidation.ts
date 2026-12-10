export const INDEX_NUMBER_PATTERN = /^FSCE\/(JHS|PRI)\/\d{2}\/\d{4}$/i;

export const isValidIndexNumber = (value: unknown): boolean =>
  typeof value === 'string' && INDEX_NUMBER_PATTERN.test(value.trim());

export const normalizeIndexNumber = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return INDEX_NUMBER_PATTERN.test(normalized) ? normalized : null;
};
