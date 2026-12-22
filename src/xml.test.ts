import { describe, expect, it } from 'vitest';
import { NfeParseError, type NfeParseErrorCode } from './errors.js';
import { DEFAULT_MAX_BYTES, readXml } from './xml.js';

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

function errorOf(fn: () => unknown): NfeParseError {
  try {
    fn();
  } catch (error) {
    if (error instanceof NfeParseError) return error;
    throw new Error(`expected NfeParseError, got ${String(error)}`);
  }
  throw new Error('expected an error, got none');
}

function expectCode(fn: () => unknown, code: NfeParseErrorCode): NfeParseError {
  const error = errorOf(fn);
  expect(error.code).toBe(code);
  return error;
}

describe('readXml', () => {
  it('returns the root element name and its content', () => {
    const root = readXml('<?xml version="1.0" encoding="UTF-8"?><a><b>1</b></a>');

    expect(root.name).toBe('a');
    expect(root.element.text('b')).toBe('1');
  });

  it('reads the same document from a string or from UTF-8 bytes', () => {
    const xml = '<a><b>CAFÉ</b></a>';

    expect(readXml(utf8(xml)).element.text('b')).toBe('CAFÉ');
    expect(readXml(xml).element.text('b')).toBe('CAFÉ');
  });

  it('ignores a UTF-8 byte order mark', () => {
    const xml = '﻿<a><b>1</b></a>';

    expect(readXml(xml).name).toBe('a');
    expect(readXml(utf8(xml)).name).toBe('a');
  });

  it('keeps every value as the exact string from the XML', () => {
    const root = readXml('<a v="007"><n>0100.10</n><z>00123</z><e>1e3</e></a>');

    expect(root.element.text('n')).toBe('0100.10');
    expect(root.element.text('z')).toBe('00123');
    expect(root.element.text('e')).toBe('1e3');
    expect(root.element.attribute('v')).toBe('007');
  });

  it('decodes the predefined entities and numeric character references', () => {
    const root = readXml('<a><b>A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos; &#233; &#xE9;</b></a>');

    expect(root.element.text('b')).toBe('A & B <C> "D" \'E\' é é');
  });

  it('does not decode an entity twice', () => {
    expect(readXml('<a><b>&amp;#233;</b></a>').element.text('b')).toBe('&#233;');
  });

  it('ignores namespace prefixes', () => {
    const root = readXml('<nfe:a xmlns:nfe="http://www.portalfiscal.inf.br/nfe"><nfe:b>1</nfe:b></nfe:a>');

    expect(root.name).toBe('a');
    expect(root.element.text('b')).toBe('1');
  });

  describe('rejects untrusted input', () => {
    it('larger than the default limit of 1 MiB', () => {
      const big = `<a>${'x'.repeat(DEFAULT_MAX_BYTES)}</a>`;

      expect(DEFAULT_MAX_BYTES).toBe(1024 * 1024);
      expectCode(() => readXml(big), 'INPUT_TOO_LARGE');
      expectCode(() => readXml(utf8(big)), 'INPUT_TOO_LARGE');
    });

    it('larger than a custom limit, counting UTF-8 bytes', () => {
      const xml = '<a>ÉÉÉÉ</a>'; // 11 characters, 15 bytes

      expect(readXml(xml, { maxBytes: 15 }).name).toBe('a');
      expectCode(() => readXml(xml, { maxBytes: 14 }), 'INPUT_TOO_LARGE');
      expectCode(() => readXml(utf8(xml), { maxBytes: 14 }), 'INPUT_TOO_LARGE');
    });

    it('with bytes that are not valid UTF-8', () => {
      const latin1 = new Uint8Array([0x3c, 0x61, 0x3e, 0xc9, 0x3c, 0x2f, 0x61, 0x3e]); // <a>É</a> in ISO-8859-1

      expectCode(() => readXml(latin1), 'INVALID_ENCODING');
    });

    it('with bytes that declare an encoding other than UTF-8', () => {
      expectCode(() => readXml(utf8('<?xml version="1.0" encoding="ISO-8859-1"?><a/>')), 'INVALID_ENCODING');
    });

    it('with an internal entity declaration (billion laughs)', () => {
      const bomb = `<?xml version="1.0"?>
        <!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">]>
        <a>&lol2;</a>`;

      expectCode(() => readXml(bomb), 'DOCTYPE_NOT_ALLOWED');
    });

    it('with an external entity (XXE)', () => {
      const xxe = '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><a>&xxe;</a>';

      expectCode(() => readXml(xxe), 'DOCTYPE_NOT_ALLOWED');
    });

    it('that is not well-formed, saying where', () => {
      const error = expectCode(() => readXml('<a>\n  <b>1</c>\n</a>'), 'INVALID_XML');

      expect(error.message).toMatch(/line 2/);
    });

    it('that is empty or not XML at all', () => {
      expectCode(() => readXml(''), 'INVALID_XML');
      expectCode(() => readXml('   '), 'INVALID_XML');
      expectCode(() => readXml('{"nfe": true}'), 'INVALID_XML');
    });

    it('with more than one root element', () => {
      expectCode(() => readXml('<a>1</a><b>2</b>'), 'INVALID_XML');
    });

    it('with an undefined entity', () => {
      expectCode(() => readXml('<a><b>&nbsp;</b></a>'), 'INVALID_XML');
    });

    it('with a character reference to an invalid code point', () => {
      expectCode(() => readXml('<a><b>&#0;</b></a>'), 'INVALID_XML');
      expectCode(() => readXml('<a><b>&#x110000;</b></a>'), 'INVALID_XML');
    });

    it('with tag names that could pollute object prototypes', () => {
      expectCode(() => readXml('<a><__proto__><x>1</x></__proto__></a>'), 'INVALID_XML');
      expectCode(() => readXml('<a><constructor>1</constructor></a>'), 'INVALID_XML');
    });

    it('with a non-positive or non-integer maxBytes option', () => {
      expect(() => readXml('<a/>', { maxBytes: 0 })).toThrow(RangeError);
      expect(() => readXml('<a/>', { maxBytes: 1.5 })).toThrow(RangeError);
    });
  });
});

describe('XmlElement', () => {
  const root = readXml(
    '<r id="R1"><one>1</one><empty/><twice>a</twice><twice>b</twice><group x="1"><v>2.50</v></group><bad>1,50</bad>' +
      '<rep><v>1</v></rep><rep><v>2</v></rep></r>',
  ).element;

  it('reads optional and required text', () => {
    expect(root.text('one')).toBe('1');
    expect(root.text('missing')).toBeUndefined();
    expect(root.requireText('one')).toBe('1');
  });

  it('treats an empty element as present with an empty string', () => {
    expect(root.text('empty')).toBe('');
  });

  it('reports a missing required field with its path', () => {
    const error = expectCode(() => root.requireText('missing'), 'INVALID_NFE');

    expect(error.path).toBe('r/missing');
    expect(error.message).toContain('<missing>');
  });

  it('rejects a field that appears twice where one is expected', () => {
    const error = expectCode(() => root.text('twice'), 'INVALID_NFE');

    expect(error.path).toBe('r/twice');
  });

  it('rejects a group where text is expected', () => {
    expectCode(() => root.text('group'), 'INVALID_NFE');
  });

  it('navigates child groups and keeps the path', () => {
    const group = root.requireChild('group');

    expect(group.path).toBe('r/group');
    expect(group.attribute('x')).toBe('1');
    expect(group.decimal('v')).toBe('2.50');
    expect(root.child('nope')).toBeUndefined();
  });

  it('accepts only plain decimals for decimal fields', () => {
    const error = expectCode(() => root.decimal('bad'), 'INVALID_NFE');

    expect(error.path).toBe('r/bad');
    expect(root.decimal('missing')).toBeUndefined();
  });

  it('lists repeated children as an array, numbering their paths from 1', () => {
    expect(root.children('rep').map((e) => e.path)).toEqual(['r/rep[1]', 'r/rep[2]']);
    expect(root.children('rep').map((e) => e.text('v'))).toEqual(['1', '2']);
    expect(root.children('group').map((e) => e.path)).toEqual(['r/group[1]']);
    expect(root.children('missing')).toEqual([]);
  });

  it('lists repeated text fields as an array', () => {
    expect(root.texts('twice')).toEqual(['a', 'b']);
    expect(root.texts('one')).toEqual(['1']);
    expect(root.texts('missing')).toEqual([]);
    expectCode(() => root.texts('group'), 'INVALID_NFE');
  });

  it('rejects text where groups are expected', () => {
    expectCode(() => root.children('one'), 'INVALID_NFE');
    expectCode(() => root.child('one'), 'INVALID_NFE');
  });

  it('lists the names of its child elements', () => {
    expect(root.requireChild('group').childNames()).toEqual(['v']);
  });
});
