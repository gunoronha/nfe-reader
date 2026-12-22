import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { ATTRIBUTE_PREFIX, TEXT_KEY, XmlElement, isXmlObject, preview } from './element.js';
import { NfeParseError } from './errors.js';

/**
 * Default input limit: 1 MiB. SEFAZ caps an authorization batch at 500 KB, so a single NF-e
 * (plus its protocol) is always well below this.
 */
export const DEFAULT_MAX_BYTES = 1024 * 1024;

export interface ReadXmlOptions {
  /** Reject inputs larger than this many bytes (UTF-8). Defaults to {@link DEFAULT_MAX_BYTES}. */
  maxBytes?: number;
}

export interface XmlRoot {
  /** Root element name, without namespace prefix. */
  name: string;
  element: XmlElement;
}

const PREDEFINED_ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

const ENTITY_REFERENCE = /&(?:#(\d+)|#x([0-9a-fA-F]+)|([^\s&;]+));/g;

/** XML 1.0 `Char` production. */
function isXmlChar(codePoint: number): boolean {
  return (
    codePoint === 0x9 ||
    codePoint === 0xa ||
    codePoint === 0xd ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff)
  );
}

/**
 * Decodes the five predefined entities and numeric character references in one pass, so `&amp;#233;`
 * correctly becomes `&#233;`. Any other entity is an error: without a DTD it cannot be defined.
 */
function decodeEntities(value: string): string {
  if (!value.includes('&')) return value;
  return value.replace(ENTITY_REFERENCE, (reference: string, decimal?: string, hex?: string, name?: string) => {
    if (name !== undefined) {
      const character = PREDEFINED_ENTITIES.get(name);
      if (character === undefined) throw new NfeParseError('INVALID_XML', `Undefined entity ${preview(reference)}.`);
      return character;
    }
    const codePoint = decimal !== undefined ? Number.parseInt(decimal, 10) : Number.parseInt(hex ?? '', 16);
    if (!isXmlChar(codePoint)) {
      throw new NfeParseError('INVALID_XML', `Character reference ${preview(reference)} is not a valid XML character.`);
    }
    return String.fromCodePoint(codePoint);
  });
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: ATTRIBUTE_PREFIX,
  textNodeName: TEXT_KEY,
  removeNSPrefix: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
  // Keep every value as the exact string: "0100.10" must not become 100.1.
  parseTagValue: false,
  parseAttributeValue: false,
  // Entities are decoded by decodeEntities() instead, which also handles numeric references.
  processEntities: false,
  htmlEntities: false,
  tagValueProcessor: (_name: string, value: string) => decodeEntities(value),
  attributeValueProcessor: (_name: string, value: string) => decodeEntities(value),
});

function tooLarge(maxBytes: number): NfeParseError {
  return new NfeParseError('INPUT_TOO_LARGE', `The input is larger than the ${maxBytes}-byte limit (option maxBytes).`);
}

function toText(input: string | Uint8Array, maxBytes: number): string {
  if (typeof input === 'string') {
    // Every UTF-16 code unit takes at least one UTF-8 byte, so check the cheap bound first.
    if (input.length > maxBytes || new TextEncoder().encode(input).byteLength > maxBytes) throw tooLarge(maxBytes);
    return input.startsWith('﻿') ? input.slice(1) : input;
  }

  if (input.byteLength > maxBytes) throw tooLarge(maxBytes);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(input);
  } catch {
    throw new NfeParseError('INVALID_ENCODING', 'The input is not valid UTF-8. NF-e XML must be encoded in UTF-8.');
  }
  const declared = /^\s*<\?xml[^>]*?\bencoding\s*=\s*["']([^"']*)["']/.exec(text)?.[1];
  if (declared !== undefined && !/^utf-?8$/i.test(declared)) {
    throw new NfeParseError('INVALID_ENCODING', `The XML declares encoding ${preview(declared)}. NF-e XML must be encoded in UTF-8.`);
  }
  return text;
}

/**
 * Parses untrusted XML into a read-only tree.
 *
 * Safety: input size is capped, DTDs are refused (so there is no entity expansion and no external
 * entity can be resolved), and the document must be well-formed with exactly one root element.
 */
export function readXml(input: string | Uint8Array, options: ReadXmlOptions = {}): XmlRoot {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError(`maxBytes must be a positive integer, received ${String(maxBytes)}.`);
  }

  const xml = toText(input, maxBytes);

  if (/<!(DOCTYPE|ENTITY)/i.test(xml)) {
    throw new NfeParseError('DOCTYPE_NOT_ALLOWED', 'DOCTYPE and ENTITY declarations are not allowed (an NF-e never has them).');
  }

  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    const { line, col, msg } = validation.err;
    throw new NfeParseError('INVALID_XML', `Invalid XML at line ${line}, column ${col}: ${msg}`);
  }

  let parsed: unknown;
  try {
    parsed = parser.parse(xml);
  } catch (error) {
    if (error instanceof NfeParseError) throw error;
    throw new NfeParseError('INVALID_XML', `Invalid XML: ${error instanceof Error ? error.message : String(error)}`);
  }

  const roots = isXmlObject(parsed) ? Object.keys(parsed) : [];
  const [name] = roots;
  if (!isXmlObject(parsed) || name === undefined || roots.length > 1) {
    throw new NfeParseError('INVALID_XML', `Expected exactly one root element, found ${roots.length}.`);
  }

  const value = parsed[name];
  if (Array.isArray(value)) {
    throw new NfeParseError('INVALID_XML', `Expected exactly one root element, found ${value.length} <${name}> elements.`);
  }
  if (isXmlObject(value)) return { name, element: new XmlElement(name, value) };
  return { name, element: new XmlElement(name, typeof value === 'string' && value !== '' ? { [TEXT_KEY]: value } : {}) };
}
