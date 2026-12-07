/** Stable id generator — uses crypto.randomUUID when available. */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC4122-ish fallback for older/non-secure contexts
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * The same id for the same input, on every device. Used where two people's
 * apps may create the same record at once — a recurring expense falling due
 * while both have the group open — so the second save finds the first one
 * instead of adding a duplicate. Four FNV-1a passes with different seeds give
 * 128 bits, formatted as a UUID (version nibble 8: custom), which is what the
 * uuid columns expect. Not for anything secret: it is a hash, not random.
 */
export function deterministicId(input: string): string {
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((seed) => {
    let hash = seed >>> 0;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  });
  const hex = words.join('');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** The id of a recurring template's occurrence on a given date. */
export function recurringOccurrenceId(templateId: string, date: string): string {
  return deterministicId(`recurring:${templateId}:${date}`);
}
