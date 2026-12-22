import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDocument } from './document.js';
import { NfeParseError } from './errors.js';
import { parseNfse } from './nfse.js';
import { parseNfe } from './parse.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), 'utf8');

describe('parseDocument', () => {
  it('reads an NF-e (nfeProc or NFe) the same way as parseNfe', () => {
    for (const name of ['nfe-proc-regime-normal.xml', 'nfe-simples-regime-regular.xml']) {
      const xml = fixture(name);

      expect(parseDocument(xml)).toEqual({ kind: 'nfe', nfe: parseNfe(xml) });
    }
  });

  it('reads an NFS-e the same way as parseNfse', () => {
    const xml = fixture('nfse-simples-me-epp.xml');

    expect(parseDocument(new TextEncoder().encode(xml))).toEqual({ kind: 'nfse', nfse: parseNfse(xml) });
  });

  it('rejects any other document, naming what it found', () => {
    try {
      parseDocument('<procEventoNFe versao="1.00"/>');
      throw new Error('expected an error');
    } catch (error) {
      expect(error).toBeInstanceOf(NfeParseError);
      expect(error).toMatchObject({ code: 'UNSUPPORTED_DOCUMENT' });
      expect(String(error)).toContain('<procEventoNFe>');
    }
  });

  it('applies the same input checks', () => {
    expect(() => parseDocument(fixture('nfse-simples-me-epp.xml'), { maxBytes: 100 })).toThrow(NfeParseError);
  });
});
