// The input schemas of the tools (JSON Schema, as MCP lists them to Claude) and a small validator for the subset they
// use, so a wrong argument is explained before anything reaches the database. Lists of allowed values come from
// @ymt/domain, the same lists the database's CHECK constraints hold.

export interface JsonSchema {
  type?: 'object' | 'string' | 'integer' | 'number' | 'boolean' | 'array';
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  enum?: readonly (string | number)[];
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  default?: unknown;
}

// ---------------------------------------------------------------- builders

type Extra = Omit<JsonSchema, 'type'>;

export const text = (description: string, extra: Extra = {}): JsonSchema => ({ type: 'string', description, ...extra });
export const oneOf = (values: readonly string[], description: string): JsonSchema => ({ type: 'string', description, enum: values });
export const integer = (description: string, extra: Extra = {}): JsonSchema => ({ type: 'integer', description, ...extra });
export const flag = (description: string): JsonSchema => ({ type: 'boolean', description });
export const listOf = (items: JsonSchema, description: string, extra: Extra = {}): JsonSchema => ({ type: 'array', description, items, ...extra });
export const id = (description: string): JsonSchema => integer(description, { minimum: 1 });
export const url = (description: string): JsonSchema => text(description, { format: 'uri', maxLength: 2000, pattern: '^https?://\\S+$' });
export const day = (description: string): JsonSchema => text(description, { format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$' });

export function object(properties: Record<string, JsonSchema>, required: readonly string[] = [], description?: string): JsonSchema {
  return { type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false };
}

/** limit and offset of a list. */
export const PAGING = {
  limit: integer('How many rows to return (1 to 50, default 20).', { minimum: 1, maximum: 50, default: 20 }),
  offset: integer('How many rows to skip, for the next page (default 0).', { minimum: 0, default: 0 }),
};

// ---------------------------------------------------------------- validation

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks a value against a schema and returns it tidied: optional keys given as null are dropped, defaults are filled
 * in, strings are trimmed. Throws an InputError naming the field.
 */
export function validate(schema: JsonSchema, value: unknown, path = 'arguments'): unknown {
  switch (schema.type) {
    case 'object': {
      if (!isObject(value)) throw new InputError(`${path} must be an object`);
      const properties = schema.properties ?? {};
      const result: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
        if (!(key in properties) && schema.additionalProperties === false) throw new InputError(`${path} has an unknown field: ${key}`);
      }
      for (const [key, child] of Object.entries(properties)) {
        const given = value[key];
        if (given === undefined || given === null) {
          if (schema.required?.includes(key)) throw new InputError(`${path}.${key} is required`);
          if (child.default !== undefined) result[key] = child.default;
          continue;
        }
        result[key] = validate(child, given, `${path}.${key}`);
      }
      return result;
    }
    case 'array': {
      if (!Array.isArray(value)) throw new InputError(`${path} must be a list`);
      if (schema.minItems !== undefined && value.length < schema.minItems) throw new InputError(`${path} needs at least ${schema.minItems} item(s)`);
      if (schema.maxItems !== undefined && value.length > schema.maxItems) throw new InputError(`${path} can have at most ${schema.maxItems} items`);
      return value.map((item, index) => (schema.items ? validate(schema.items, item, `${path}[${index}]`) : item));
    }
    case 'string': {
      if (typeof value !== 'string') throw new InputError(`${path} must be text`);
      const trimmed = value.trim();
      if (schema.enum && !schema.enum.includes(trimmed)) throw new InputError(`${path} must be one of: ${schema.enum.join(', ')}`);
      if (trimmed.length < (schema.minLength ?? 1)) throw new InputError(`${path} is empty`);
      if (schema.maxLength !== undefined && trimmed.length > schema.maxLength) {
        throw new InputError(`${path} is longer than ${schema.maxLength} characters`);
      }
      if (schema.pattern && !new RegExp(schema.pattern).test(trimmed)) {
        throw new InputError(schema.format === 'date' ? `${path} must be a date YYYY-MM-DD` : schema.format === 'uri'
          ? `${path} must be an http(s) address` : `${path} is not in the expected form`);
      }
      if (schema.format === 'date' && Number.isNaN(Date.parse(`${trimmed}T00:00:00Z`))) throw new InputError(`${path} must be a date YYYY-MM-DD`);
      return trimmed;
    }
    case 'integer':
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value) || (schema.type === 'integer' && !Number.isInteger(value))) {
        throw new InputError(`${path} must be ${schema.type === 'integer' ? 'a whole number' : 'a number'}`);
      }
      if (schema.minimum !== undefined && value < schema.minimum) throw new InputError(`${path} must be at least ${schema.minimum}`);
      if (schema.maximum !== undefined && value > schema.maximum) throw new InputError(`${path} must be at most ${schema.maximum}`);
      return value;
    }
    case 'boolean': {
      if (typeof value !== 'boolean') throw new InputError(`${path} must be true or false`);
      return value;
    }
    default:
      return value;
  }
}
