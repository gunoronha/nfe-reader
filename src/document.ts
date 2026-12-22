import { NfeParseError } from './errors.js';
import { readNfse } from './nfse.js';
import type { Nfse } from './nfse-types.js';
import { readNfe } from './parse.js';
import type { Nfe } from './types.js';
import { readXml, type ReadXmlOptions } from './xml.js';

/** An NF-e or an NFS-e, discriminated by `kind`. */
export type FiscalDocument = { kind: 'nfe'; nfe: Nfe } | { kind: 'nfse'; nfse: Nfse };

/**
 * Reads an NF-e (`<nfeProc>` or `<NFe>`) or an NFS-e Nacional (`<NFSe>`), whichever the XML is.
 * Same input checks as {@link parseNfe}; the XML is parsed once.
 *
 * @throws {NfeParseError} `UNSUPPORTED_DOCUMENT` for any other root; the other codes as in parseNfe/parseNfse.
 */
export function parseDocument(input: string | Uint8Array, options: ReadXmlOptions = {}): FiscalDocument {
  const root = readXml(input, options);
  if (root.name === 'nfeProc' || root.name === 'NFe') return { kind: 'nfe', nfe: readNfe(root) };
  if (root.name === 'NFSe') return { kind: 'nfse', nfse: readNfse(root) };
  throw new NfeParseError(
    'UNSUPPORTED_DOCUMENT',
    `Expected an NF-e (<nfeProc> or <NFe>) or an NFS-e Nacional (<NFSe>), found <${root.name}>.`,
  );
}
