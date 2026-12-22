// Turns what a person typed into a pattern for the database's `ilike`. The characters that have a meaning there (quote,
// backslash and the wildcards % and *) become `_`, which matches any one character, so typed text cannot break or widen
// the filter.

/** The text with nothing in it that `ilike` or `.or()` would read as an instruction. */
export const literalPattern = (text: string): string => text.trim().replace(/["\\%*]/g, '_');

/** A quoted `*text*` pattern for an `ilike` inside `.or()`. */
export const containsPattern = (text: string): string => `"*${literalPattern(text)}*"`;

/** A `text%` pattern for `.ilike()`: names that begin with what was typed. */
export const startsWithPattern = (text: string): string => `${literalPattern(text)}%`;
