import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NfeParseError, type NfeParseErrorCode } from './errors.js';
import { parseNfe } from './parse.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), 'utf8');

const regimeNormal = fixture('nfe-proc-regime-normal.xml');
const simplesRegular = fixture('nfe-simples-regime-regular.xml');
const simplesWithoutRegular = fixture('nfe-simples-sem-regime-regular.xml');

function expectCode(fn: () => unknown, code: NfeParseErrorCode): NfeParseError {
  try {
    fn();
  } catch (error) {
    if (!(error instanceof NfeParseError)) throw error;
    expect(error.code).toBe(code);
    return error;
  }
  throw new Error('expected an NfeParseError, got none');
}

/** Replaces exactly one occurrence, so a typo in a test fails loudly instead of testing nothing. */
function edit(xml: string, from: string | RegExp, to: string): string {
  const count = typeof from === 'string' ? xml.split(from).length - 1 : (xml.match(new RegExp(from, 'g')) ?? []).length;
  if (count !== 1) throw new Error(`expected exactly one match for ${String(from)}, found ${count}`);
  return xml.replace(from, to);
}

describe('parseNfe — nfeProc from an issuer in the regular regime (CRT 3)', () => {
  const nfe = parseNfe(regimeNormal);

  it('reads the identification', () => {
    expect(nfe).toMatchObject({
      accessKey: '35261212ABC34501DE35550010000001231123456781',
      layoutVersion: '4.00',
      model: '55',
      series: '1',
      number: '123',
      issuedAt: '2026-12-15T10:30:00-03:00',
      operationNature: 'VENDA DE MERCADORIA',
      operationType: '1',
      purpose: '1',
      environment: '2',
    });
  });

  it('reads the issuer, including an alphanumeric CNPJ and decoded entities', () => {
    expect(nfe.issuer).toEqual({
      taxId: { type: 'CNPJ', value: '12ABC34501DE35' },
      name: 'FORNECEDOR FICTICIO & CIA LTDA',
      tradeName: 'FORNECEDOR FICTICIO',
      stateRegistration: '111111111111',
      address: { cityCode: '3550308', cityName: 'SAO PAULO', state: 'SP' },
      taxRegimeCode: '3',
    });
  });

  it('reads the recipient', () => {
    expect(nfe.recipient).toEqual({
      taxId: { type: 'CNPJ', value: '12345678000195' },
      name: 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL',
      stateRegistration: '9999999999',
      address: { cityCode: '4106902', cityName: 'CURITIBA', state: 'PR' },
    });
  });

  it('reads each item with prices as exact decimal strings', () => {
    expect(nfe.items).toHaveLength(2);
    expect(nfe.items[0]).toMatchObject({
      itemNumber: 1,
      productCode: 'PROD-001',
      description: 'PRODUTO DE TESTE A',
      ncm: '84713012',
      cfop: '6102',
      unit: 'UN',
      quantity: '2.0000',
      unitPrice: '500.0000000000',
      totalPrice: '1000.00',
    });
    expect(nfe.items[1]?.description).toBe('CAFÉ TORRADO DE TESTE');
  });

  it('reads ICMS, IPI, PIS and COFINS of an item', () => {
    expect(nfe.items[0]?.taxes).toMatchObject({
      icms: { group: 'ICMS00', origin: '0', cst: '00', baseAmount: '1000.00', rate: '12.00', amount: '120.00' },
      ipi: { group: 'IPITrib', cst: '50', baseAmount: '1000.00', rate: '5.00', amount: '50.00' },
      pis: { group: 'PISAliq', cst: '01', baseAmount: '1000.00', rate: '1.65', amount: '16.50' },
      cofins: { group: 'COFINSAliq', cst: '01', baseAmount: '1000.00', rate: '7.60', amount: '76.00' },
    });
    expect(nfe.items[1]?.taxes.icms).toEqual({ group: 'ICMS40', origin: '0', cst: '40' });
    expect(nfe.items[1]?.taxes.ipi).toBeUndefined();
    expect(nfe.items[1]?.taxes.pis).toEqual({ group: 'PISNT', cst: '06' });
  });

  it('reads the IBS/CBS group of the item (gIBSCBS)', () => {
    expect(nfe.items[0]?.taxes.ibsCbs).toEqual({
      cst: '000',
      classificationCode: '000001',
      calculation: {
        kind: 'standard',
        baseAmount: '1000.00',
        ibsState: { rate: '0.1000', amount: '1.00' },
        ibsMunicipal: { rate: '0.0000', amount: '0.00' },
        ibsAmount: '1.00',
        cbs: { rate: '0.9000', amount: '9.00' },
      },
    });
  });

  it('reads a rate reduction (gRed)', () => {
    const calculation = nfe.items[1]?.taxes.ibsCbs?.calculation;

    expect(calculation?.kind).toBe('standard');
    if (calculation?.kind !== 'standard') return;
    expect(calculation.ibsState.rateReduction).toEqual({ reductionRate: '60.0000', effectiveRate: '0.0400' });
    expect(calculation.cbs).toEqual({
      rate: '0.9000',
      amount: '0.90',
      rateReduction: { reductionRate: '60.0000', effectiveRate: '0.3600' },
    });
  });

  it('reads the totals, including IBSCBSTot and vNFTot', () => {
    expect(nfe.totals.icms).toMatchObject({
      icmsBase: '1000.00',
      icms: '120.00',
      products: '1250.00',
      ipi: '50.00',
      pis: '16.50',
      cofins: '76.00',
      invoiceTotal: '1300.00',
    });
    expect(nfe.totals.icms.approximateTaxes).toBeUndefined();
    expect(nfe.totals.ibsCbs).toEqual({
      baseAmount: '1250.00',
      ibs: {
        state: { deferral: '0.00', refund: '0.00', amount: '1.10' },
        municipal: { deferral: '0.00', refund: '0.00', amount: '0.00' },
        amount: '1.10',
        presumedCredit: '0.00',
        presumedCreditSuspended: '0.00',
      },
      cbs: { deferral: '0.00', refund: '0.00', amount: '9.90', presumedCredit: '0.00', presumedCreditSuspended: '0.00' },
    });
    expect(nfe.totals.totalWithIbsCbsIs).toBe('1311.00');
  });

  it('reads the authorization protocol', () => {
    expect(nfe.protocol).toEqual({
      accessKey: nfe.accessKey,
      receivedAt: '2026-12-15T10:31:12-03:00',
      protocolNumber: '135260000000001',
      statusCode: '100',
      statusMessage: 'Autorizado o uso da NF-e',
    });
  });

  it('gives the same result for UTF-8 bytes', () => {
    expect(parseNfe(new TextEncoder().encode(regimeNormal))).toEqual(nfe);
  });

  it('returns plain data that survives a JSON round trip', () => {
    expect(JSON.parse(JSON.stringify(nfe))).toEqual(nfe);
  });
});

describe('parseNfe — Simples Nacional issuer that opted for the regular IBS/CBS regime', () => {
  const nfe = parseNfe(simplesRegular);

  it('reads an <NFe> root without a protocol', () => {
    expect(nfe.accessKey).toBe('41270298765432000198550010000045671876543214');
    expect(nfe.protocol).toBeUndefined();
  });

  it('reads CRT and tpRegimeIBSCBS', () => {
    expect(nfe.issuer.taxRegimeCode).toBe('1');
    expect(nfe.issuer.ibsCbsRegimeType).toBe('1');
  });

  it('reads cAtivSN and the ICMS credit of the Simples Nacional', () => {
    expect(nfe.items[0]?.simplesNacionalActivityCode).toBe('01');
    expect(nfe.items[0]?.taxes.icms).toEqual({
      group: 'ICMSSN101',
      origin: '0',
      csosn: '101',
      simplesNacionalCreditRate: '2.5600',
      simplesNacionalCreditAmount: '32.00',
    });
  });

  it('has no PIS/COFINS and a standard IBS/CBS calculation', () => {
    const taxes = nfe.items[0]?.taxes;

    expect(taxes?.pis).toBeUndefined();
    expect(taxes?.cofins).toBeUndefined();
    expect(taxes?.ibsCbs?.calculation).toMatchObject({ kind: 'standard', ibsAmount: '1.26', cbs: { amount: '110.00' } });
    expect(taxes?.ibsCbs?.simplesNacional).toBeUndefined();
  });
});

describe('parseNfe — Simples Nacional issuer without the regular IBS/CBS regime', () => {
  const nfe = parseNfe(simplesWithoutRegular);

  it('has no tpRegimeIBSCBS', () => {
    expect(nfe.issuer.taxRegimeCode).toBe('1');
    expect(nfe.issuer.ibsCbsRegimeType).toBeUndefined();
  });

  it('reads gTribSN instead of gIBSCBS', () => {
    expect(nfe.items[0]?.taxes.ibsCbs).toEqual({
      cst: '000',
      classificationCode: '000001',
      simplesNacional: {
        ibs: { rate: '0.0500', amount: '0.25' },
        cbs: { rate: '3.9500', amount: '19.75' },
      },
    });
  });

  it('reads the gTribSN totals', () => {
    expect(nfe.totals.ibsCbs).toEqual({ simplesNacional: { ibs: '0.25', cbs: '19.75' } });
    expect(nfe.totals.totalWithIbsCbsIs).toBeUndefined();
  });
});

describe('parseNfe — Imposto Seletivo (NT 2026.013 layout)', () => {
  const nfe = parseNfe(fixture('nfe-imposto-seletivo.xml'));

  it('reads the item selective tax', () => {
    expect(nfe.items[0]?.taxes.selectiveTax).toEqual({
      cst: '000',
      classificationCode: '000001',
      calculation: { baseAmount: '1000.00', rate: '5.0000', amount: '50.00', alcohol: { content: '4.5' } },
    });
  });

  it('reads the ISTot total', () => {
    expect(nfe.totals.selectiveTax).toBe('50.00');
    expect(nfe.totals.totalWithIbsCbsIs).toBe('1139.00');
  });

  it('leaves both absent in a document without IS', () => {
    const other = parseNfe(regimeNormal);

    expect(other.items.map((item) => item.taxes.selectiveTax)).toEqual([undefined, undefined]);
    expect(other.totals.selectiveTax).toBeUndefined();
  });
});

describe('parseNfe — government purchase (gCompraGov)', () => {
  const keyA = '35261212ABC34501DE35550010000001231123456781';
  const keyB = '41270298765432000198550010000045671876543214';
  const withGov = (inner: string) =>
    edit(regimeNormal, '<verProc>nfe-reader-fixture</verProc>', `<verProc>nfe-reader-fixture</verProc><gCompraGov>${inner}</gCompraGov>`);

  it('reads the group with its earlier document keys', () => {
    const nfe = parseNfe(withGov(`<tpEnteGov>4</tpEnteGov><pRedutor>10.0000</pRedutor><tpOperGov>1</tpOperGov><refDFeAnt>${keyA}</refDFeAnt><refDFeAnt>${keyB}</refDFeAnt>`));

    expect(nfe.governmentPurchase).toEqual({
      entityType: '4',
      rateReduction: '10.0000',
      operationType: '1',
      previousDocumentKeys: [keyA, keyB],
    });
  });

  it('returns an empty key list when there is no refDFeAnt', () => {
    const nfe = parseNfe(withGov('<tpEnteGov>1</tpEnteGov><pRedutor>0.0000</pRedutor><tpOperGov>3</tpOperGov>'));

    expect(nfe.governmentPurchase?.previousDocumentKeys).toEqual([]);
  });

  it('is absent from an ordinary NF-e', () => {
    expect(parseNfe(regimeNormal).governmentPurchase).toBeUndefined();
  });

  it('rejects a malformed earlier document key', () => {
    const error = expectCode(
      () => parseNfe(withGov('<tpEnteGov>4</tpEnteGov><pRedutor>10.0000</pRedutor><tpOperGov>1</tpOperGov><refDFeAnt>123</refDFeAnt>')),
      'INVALID_NFE',
    );

    expect(error.path).toBe('nfeProc/NFe/infNFe/ide/gCompraGov/refDFeAnt');
  });
});

describe('parseNfe — NF-e issued before the tax reform', () => {
  const legacy = regimeNormal
    .replace(/<IBSCBS>[\s\S]*?<\/IBSCBS>/g, '')
    .replace(/<IBSCBSTot>[\s\S]*?<\/IBSCBSTot>/, '')
    .replace(/<vNFTot>.*?<\/vNFTot>/, '');

  it('parses without the IBS/CBS groups', () => {
    const nfe = parseNfe(legacy);

    expect(nfe.items.map((item) => item.taxes.ibsCbs)).toEqual([undefined, undefined]);
    expect(nfe.totals.ibsCbs).toBeUndefined();
    expect(nfe.totals.totalWithIbsCbsIs).toBeUndefined();
    expect(nfe.totals.icms.invoiceTotal).toBe('1300.00');
  });
});

describe('parseNfe — rejects', () => {
  it('a document that is not an NF-e', () => {
    const error = expectCode(() => parseNfe('<enviNFe><idLote>1</idLote></enviNFe>'), 'NOT_NFE');

    expect(error.message).toContain('<enviNFe>');
    expectCode(() => parseNfe('<html><body>oi</body></html>'), 'NOT_NFE');
  });

  it('an nfeProc without NFe or an NFe without infNFe', () => {
    expectCode(() => parseNfe('<nfeProc versao="4.00"><protNFe/></nfeProc>'), 'NOT_NFE');
    expectCode(() => parseNfe('<NFe><Signature/></NFe>'), 'NOT_NFE');
  });

  it('an NFC-e (modelo 65)', () => {
    const error = expectCode(() => parseNfe(edit(simplesRegular, '<mod>55</mod>', '<mod>65</mod>')), 'UNSUPPORTED_MODEL');

    expect(error.message).toContain('65');
  });

  it('a missing required field, with its path', () => {
    const error = expectCode(() => parseNfe(edit(simplesRegular, '<CRT>1</CRT>', '')), 'INVALID_NFE');

    expect(error.path).toBe('NFe/infNFe/emit/CRT');
  });

  it('a CRT value outside the layout', () => {
    expectCode(() => parseNfe(edit(simplesRegular, '<CRT>1</CRT>', '<CRT>5</CRT>')), 'INVALID_NFE');
  });

  it('a tpRegimeIBSCBS value outside the layout', () => {
    expectCode(
      () => parseNfe(edit(simplesRegular, '<tpRegimeIBSCBS>1</tpRegimeIBSCBS>', '<tpRegimeIBSCBS>9</tpRegimeIBSCBS>')),
      'INVALID_NFE',
    );
  });

  it('a monetary value that is not a plain decimal', () => {
    const error = expectCode(
      () => parseNfe(edit(simplesRegular, '<vProd>1250.00</vProd>\n        <cEANTrib>', '<vProd>1.250,00</vProd>\n        <cEANTrib>')),
      'INVALID_NFE',
    );

    expect(error.path).toBe('NFe/infNFe/det[1]/prod/vProd');
  });

  it('a group that appears twice where the layout allows one', () => {
    const emit = /<emit>[\s\S]*?<\/emit>/.exec(simplesRegular)?.[0] ?? '';

    expectCode(() => parseNfe(edit(simplesRegular, emit, emit + emit)), 'INVALID_NFE');
  });

  it('an infNFe Id without the NFe prefix or with a malformed key', () => {
    const key = '41270298765432000198550010000045671876543214';

    expectCode(() => parseNfe(edit(simplesRegular, `Id="NFe${key}"`, `Id="${key}"`)), 'INVALID_NFE');
    expectCode(() => parseNfe(edit(simplesRegular, `Id="NFe${key}"`, `Id="NFe${key.slice(1)}"`)), 'INVALID_NFE');
  });

  it('a protocol for another access key', () => {
    const error = expectCode(
      () => parseNfe(edit(regimeNormal, /<chNFe>\w+<\/chNFe>/, '<chNFe>35261212ABC34501DE35550010000001231123456782</chNFe>')),
      'INVALID_NFE',
    );

    expect(error.path).toBe('nfeProc/protNFe/infProt/chNFe');
  });

  it('an NF-e without items or with an invalid item number', () => {
    const det = /<det nItem="1">[\s\S]*?<\/det>/.exec(simplesRegular)?.[0] ?? '';

    expectCode(() => parseNfe(edit(simplesRegular, det, '')), 'INVALID_NFE');
    expectCode(() => parseNfe(edit(simplesRegular, '<det nItem="1">', '<det nItem="0">')), 'INVALID_NFE');
    expectCode(() => parseNfe(edit(simplesRegular, '<det nItem="1">', '<det nItem="abc">')), 'INVALID_NFE');
  });

  it('a CNPJ or CPF with an invalid format', () => {
    expectCode(() => parseNfe(edit(simplesRegular, '<CNPJ>98765432000198</CNPJ>', '<CNPJ>98.765.432/0001-98</CNPJ>')), 'INVALID_NFE');
    expectCode(
      () => parseNfe(edit(simplesRegular, '<CNPJ>12345678000195</CNPJ>', '<CPF>123</CPF>')),
      'INVALID_NFE',
    );
  });

  it('unsafe XML before reading anything', () => {
    expectCode(() => parseNfe('<!DOCTYPE NFe [<!ENTITY x SYSTEM "file:///etc/passwd">]><NFe>&x;</NFe>'), 'DOCTYPE_NOT_ALLOWED');
    expectCode(() => parseNfe(simplesRegular, { maxBytes: 1000 }), 'INPUT_TOO_LARGE');
  });
});
