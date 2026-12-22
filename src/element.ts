import { NfeParseError } from './errors.js';
import type { Decimal } from './types.js';

export const TEXT_KEY = '#text';
export const ATTRIBUTE_PREFIX = '@_';

const DECIMAL = /^\d+(\.\d+)?$/;
const PREVIEW_LENGTH = 40;

/** An element as produced by fast-xml-parser: child elements, `@_` attributes and `#text`. */
export type XmlObject = { readonly [key: string]: unknown };

export function isXmlObject(value: unknown): value is XmlObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Quotes an untrusted value for an error message, truncating long ones. */
export function preview(value: string): string {
  const short = value.length > PREVIEW_LENGTH ? `${value.slice(0, PREVIEW_LENGTH)}…` : value;
  return JSON.stringify(short);
}

/** Keys of the child elements of a parsed node (not attributes, not text). */
function childKeys(node: XmlObject): string[] {
  return Object.keys(node).filter((key) => key !== TEXT_KEY && !key.startsWith(ATTRIBUTE_PREFIX));
}

function isOneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

/**
 * Read-only view of a parsed element that knows its path in the document, so every error
 * points at the offending tag (e.g. `NFe/infNFe/det[2]/prod/vProd`).
 *
 * The tree comes from untrusted input: every read checks the shape it expects (text vs. group,
 * single vs. repeated) and reports anything else as `INVALID_NFE`.
 */
export class XmlElement {
  readonly path: string;
  readonly #node: XmlObject;

  constructor(path: string, node: XmlObject) {
    this.path = path;
    this.#node = node;
  }

  has(name: string): boolean {
    return this.#raw(name) !== undefined;
  }

  /** Names of the child elements, in document order. */
  childNames(): string[] {
    return childKeys(this.#node);
  }

  /** A child group that may appear at most once. */
  child(name: string): XmlElement | undefined {
    const value = this.#single(name);
    return value === undefined ? undefined : toElement(name, `${this.path}/${name}`, value);
  }

  requireChild(name: string): XmlElement {
    const element = this.child(name);
    if (element === undefined) throw this.invalid(name, `Missing required group <${name}> in <${this.#name}>.`);
    return element;
  }

  /** A child group that may repeat. Paths are numbered from 1: `det[1]`, `det[2]`... */
  children(name: string): XmlElement[] {
    const value = this.#raw(name);
    if (value === undefined) return [];
    const list: unknown[] = Array.isArray(value) ? value : [value];
    return list.map((item, index) => toElement(name, `${this.path}/${name}[${index + 1}]`, item));
  }

  /** Text of a child element that may appear at most once; `''` for an empty element. */
  text(name: string): string | undefined {
    const value = this.#single(name);
    return value === undefined ? undefined : this.#textOf(name, value);
  }

  /** Text of a child element that may repeat, in document order. */
  texts(name: string): string[] {
    const value = this.#raw(name);
    if (value === undefined) return [];
    const list: unknown[] = Array.isArray(value) ? value : [value];
    return list.map((item) => this.#textOf(name, item));
  }

  /** Like {@link text}, but an empty element counts as absent. */
  optionalText(name: string): string | undefined {
    const text = this.text(name);
    return text === '' ? undefined : text;
  }

  requireText(name: string): string {
    const text = this.optionalText(name);
    if (text === undefined) throw this.#missing(name);
    return text;
  }

  /** Optional text that must match `pattern`; `description` completes "must be ...". */
  match(name: string, pattern: RegExp, description: string): string | undefined {
    const text = this.optionalText(name);
    if (text !== undefined && !pattern.test(text)) {
      throw this.invalid(name, `<${name}> must be ${description}, found ${preview(text)}.`);
    }
    return text;
  }

  requireMatch(name: string, pattern: RegExp, description: string): string {
    const text = this.match(name, pattern, description);
    if (text === undefined) throw this.#missing(name);
    return text;
  }

  /** Optional text restricted to the values the layout allows. */
  oneOf<T extends string>(name: string, values: readonly T[]): T | undefined {
    const text = this.optionalText(name);
    if (text === undefined) return undefined;
    if (!isOneOf(values, text)) {
      throw this.invalid(name, `<${name}> must be one of ${values.join(', ')}, found ${preview(text)}.`);
    }
    return text;
  }

  requireOneOf<T extends string>(name: string, values: readonly T[]): T {
    const value = this.oneOf(name, values);
    if (value === undefined) throw this.#missing(name);
    return value;
  }

  /** A decimal number kept as the exact string from the XML. */
  decimal(name: string): Decimal | undefined {
    const text = this.text(name);
    if (text === undefined) return undefined;
    if (!DECIMAL.test(text)) {
      throw this.invalid(name, `<${name}> must be a decimal number like 1234.56, found ${preview(text)}.`);
    }
    return text;
  }

  requireDecimal(name: string): Decimal {
    const value = this.decimal(name);
    if (value === undefined) throw this.#missing(name);
    return value;
  }

  attribute(name: string): string | undefined {
    const value = this.#raw(`${ATTRIBUTE_PREFIX}${name}`);
    return typeof value === 'string' ? value : undefined;
  }

  requireAttribute(name: string): string {
    const value = this.attribute(name);
    if (value === undefined || value === '') {
      throw this.invalid(`@${name}`, `Missing required attribute ${name} in <${this.#name}>.`);
    }
    return value;
  }

  /** Error for a problem with the child (or `@attribute`) called `name`. */
  invalid(name: string, message: string): NfeParseError {
    return new NfeParseError('INVALID_NFE', message, `${this.path}/${name}`);
  }

  get #name(): string {
    return (this.path.split('/').pop() ?? this.path).replace(/\[\d+\]$/, '');
  }

  #raw(name: string): unknown {
    return Object.hasOwn(this.#node, name) ? this.#node[name] : undefined;
  }

  #single(name: string): unknown {
    const value = this.#raw(name);
    if (Array.isArray(value)) {
      throw this.invalid(name, `<${name}> appears ${value.length} times in <${this.#name}>, but the layout allows only one.`);
    }
    return value;
  }

  #textOf(name: string, value: unknown): string {
    if (typeof value === 'string') return value;
    if (isXmlObject(value) && childKeys(value).length === 0) {
      const text = value[TEXT_KEY];
      return typeof text === 'string' ? text : '';
    }
    throw this.invalid(name, `Expected <${name}> to contain text, found child elements.`);
  }

  #missing(name: string): NfeParseError {
    return this.invalid(name, `Missing required field <${name}> in <${this.#name}>.`);
  }
}

function toElement(name: string, path: string, value: unknown): XmlElement {
  if (value === '') return new XmlElement(path, {});
  if (isXmlObject(value)) return new XmlElement(path, value);
  throw new NfeParseError('INVALID_NFE', `Expected <${name}> to be a group, found text.`, path);
}

/** Removes the properties whose value is `undefined`, so results print and compare cleanly. */
export function prune<T extends object>(value: T): T {
  for (const key of Object.keys(value)) {
    if (Reflect.get(value, key) === undefined) Reflect.deleteProperty(value, key);
  }
  return value;
}
