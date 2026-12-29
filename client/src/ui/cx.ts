/** Joins class names and skips empty ones. */
export const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');
