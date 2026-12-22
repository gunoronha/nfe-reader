import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NfeParseError, type NfeParseErrorCode } from './errors.js';
import { parseNfse } from './nfse.js';

const fixture = (name: string): string =>
  readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), 'utf8');

const simplesMeEpp = fixture('nfse-simples-me-epp.xml');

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

function edit(xml: string, from: string, to: string): string {
  const count = xml.split(from).length - 1;
  if (count !== 1) throw new Error(`expected exactly one match for ${from}, found ${count}`);
  return xml.replace(from, to);
}

describe('parseNfse — NFS-e Nacional from a Simples Nacional ME/EPP provider', () => {
  const nfse = parseNfse(simplesMeEpp);

  it('reads the identification', () => {
    expect(nfse).toMatchObject({
      accessKey: '355030822987654320001980000000000123270200001AB127',
      layoutVersion: '1.02',
      number: '123',
      statusCode: '100',
      processedAt: '2027-02-10T10:00:00-03:00',
      issuedAt: '2027-02-10T09:55:00-03:00',
      competenceDate: '2027-02-10',
      environment: '2',
      issuerRole: '1',
      purpose: '0',
    });
  });

  it('reads the issuer', () => {
    expect(nfse.issuer).toEqual({
      taxId: { type: 'CNPJ', value: '98765432000198' },
      name: 'ESTUDIO FICTICIO DE SOFTWARE LTDA',
      address: { cityCode: '3550308', state: 'SP' },
    });
  });

  it('reads the provider and its regime, taking the name from emit when the provider issued the note', () => {
    expect(nfse.provider).toEqual({
      taxId: { type: 'CNPJ', value: '98765432000198' },
      name: 'ESTUDIO FICTICIO DE SOFTWARE LTDA',
      municipalRegistration: '12345678',
      simplesNacionalStatus: '3',
      simplesNacionalAssessment: '1',
      specialRegime: '0',
    });
  });

  it('reads the taker and the service', () => {
    expect(nfse.taker).toEqual({ taxId: { type: 'CNPJ', value: '12345678000195' }, name: 'COMPRADOR FICTICIO LTDA' });
    expect(nfse.service).toEqual({
      nationalCode: '010101',
      nbsCode: '115013000',
      description: 'DESENVOLVIMENTO DE SOFTWARE SOB ENCOMENDA (SERVIÇO FICTÍCIO)',
    });
  });

  it('reads the amounts as exact decimal strings', () => {
    expect(nfse.amounts).toEqual({ service: '2000.00', net: '2000.00' });
  });

  it('reads IBS/CBS declared in the DPS and calculated by the national system', () => {
    expect(nfse.ibsCbs).toEqual({
      declared: { cst: '000', classificationCode: '000001', finalConsumer: '0' },
      calculated: {
        localityCode: '3550308',
        rates: {
          baseAmount: '2000.00',
          ibsState: { rate: '0.05', effectiveRate: '0.05' },
          ibsMunicipal: { rate: '0.05', effectiveRate: '0.05' },
          cbs: { rate: '8.80', effectiveRate: '8.80' },
        },
        invoiceTotal: '2178.00',
        ibs: { amount: '2.00', state: { amount: '1.00' }, municipal: { amount: '1.00' } },
        cbs: { amount: '176.00' },
      },
    });
  });

  it('gives the same result for UTF-8 bytes', () => {
    expect(parseNfse(new TextEncoder().encode(simplesMeEpp))).toEqual(nfse);
  });
});

describe('parseNfse — other cases from the layout', () => {
  it('reads regApIBSCBSSN when present (announced by NT 009)', () => {
    const xml = edit(simplesMeEpp, '<regApTribSN>1</regApTribSN>', '<regApTribSN>1</regApTribSN><regApIBSCBSSN>3</regApIBSCBSSN>');

    expect(parseNfse(xml).provider.ibsCbsSimplesAssessment).toBe('3');
  });

  it('keeps prest/xNome and does not borrow emit/xNome when the taker issued the note', () => {
    const takerIssued = edit(simplesMeEpp, '<tpEmit>1</tpEmit>', '<tpEmit>2</tpEmit>');

    expect(parseNfse(takerIssued).provider.name).toBeUndefined();
    expect(parseNfse(edit(simplesMeEpp, '<IM>12345678</IM>', '<xNome>PRESTADOR FICTICIO</xNome>')).provider.name).toBe('PRESTADOR FICTICIO');
  });

  it('reads a foreign provider (NIF) and a provider without tax ID (cNaoNIF)', () => {
    const nif = edit(simplesMeEpp, '<CNPJ>98765432000198</CNPJ>\n          <IM>', '<NIF>FOREIGN-123</NIF>\n          <IM>');
    const none = edit(simplesMeEpp, '<CNPJ>98765432000198</CNPJ>\n          <IM>', '<cNaoNIF>1</cNaoNIF>\n          <IM>');

    expect(parseNfse(nif).provider.taxId).toEqual({ type: 'FOREIGN', value: 'FOREIGN-123' });
    expect(parseNfse(none).provider.taxId).toBeUndefined();
  });

  it('reads an NFS-e without IBS/CBS groups (MEI)', () => {
    const mei = edit(
      edit(simplesMeEpp, '<opSimpNac>3</opSimpNac>\n            <regApTribSN>1</regApTribSN>', '<opSimpNac>2</opSimpNac>'),
      simplesMeEpp.slice(simplesMeEpp.indexOf('    <IBSCBS>\n      <cLocalidadeIncid>'), simplesMeEpp.indexOf('    <DPS versao')),
      '',
    ).replace(/<IBSCBS>\s*<indFinal>[\s\S]*?<\/IBSCBS>/, '');
    const nfse = parseNfse(mei);

    expect(nfse.provider.simplesNacionalStatus).toBe('2');
    expect(nfse.ibsCbs).toBeUndefined();
  });

  it('reads deferral, presumed credit, regular taxation and government purchase groups', () => {
    const declared = edit(
      simplesMeEpp,
      '<cClassTrib>000001</cClassTrib>',
      '<cClassTrib>000001</cClassTrib><gIBSCBS><cCredPres>01</cCredPres><gTribRegular><CSTReg>000</CSTReg><cClassTribReg>000001</cClassTribReg></gTribRegular>' +
        '<gDif><pDifUF>10.00</pDifUF><pDifMun>10.00</pDifMun><pDifCBS>20.00</pDifCBS></gDif></gIBSCBS>',
    );
    const calculated = edit(
      declared,
      '<gCBS>\n          <vCBS>176.00</vCBS>\n        </gCBS>',
      '<gCBS><gCBSCredPres><pCredPresCBS>1.00</pCredPresCBS><vCredPresCBS>20.00</vCredPresCBS></gCBSCredPres><vDifCBS>35.20</vDifCBS><vCBS>176.00</vCBS></gCBS>' +
        '<gTribRegular><pAliqEfeRegIBSUF>0.05</pAliqEfeRegIBSUF><vTribRegIBSUF>1.00</vTribRegIBSUF><pAliqEfeRegIBSMun>0.05</pAliqEfeRegIBSMun>' +
        '<vTribRegIBSMun>1.00</vTribRegIBSMun><pAliqEfeRegCBS>8.80</pAliqEfeRegCBS><vTribRegCBS>176.00</vTribRegCBS></gTribRegular>' +
        '<gTribCompraGov><pIBSUF>0.05</pIBSUF><vIBSUF>1.00</vIBSUF><pIBSMun>0.05</pIBSMun><vIBSMun>1.00</vIBSMun><pCBS>8.80</pCBS><vCBS>176.00</vCBS></gTribCompraGov>',
    );
    const ibsCbs = parseNfse(calculated).ibsCbs;

    expect(ibsCbs?.declared).toEqual({
      cst: '000',
      classificationCode: '000001',
      finalConsumer: '0',
      presumedCreditCode: '01',
      regularTaxation: { cst: '000', classificationCode: '000001' },
      deferral: { ibsStateRate: '10.00', ibsMunicipalRate: '10.00', cbsRate: '20.00' },
    });
    expect(ibsCbs?.calculated?.cbs).toEqual({ amount: '176.00', deferral: '35.20', presumedCredit: { rate: '1.00', amount: '20.00' } });
    expect(ibsCbs?.calculated?.regularTaxation).toEqual({
      ibsStateRate: '0.05',
      ibsStateAmount: '1.00',
      ibsMunicipalRate: '0.05',
      ibsMunicipalAmount: '1.00',
      cbsRate: '8.80',
      cbsAmount: '176.00',
    });
    expect(ibsCbs?.calculated?.governmentPurchase).toEqual({
      ibsStateRate: '0.05',
      ibsStateAmount: '1.00',
      ibsMunicipalRate: '0.05',
      ibsMunicipalAmount: '1.00',
      cbsRate: '8.80',
      cbsAmount: '176.00',
    });
  });
});

describe('parseNfse — rejects', () => {
  it('a document that is not an NFS-e', () => {
    const error = expectCode(() => parseNfse('<nfeProc versao="4.00"><NFe/></nfeProc>'), 'NOT_NFSE');

    expect(error.message).toContain('<nfeProc>');
    expectCode(() => parseNfse('<DPS versao="1.02"><infDPS/></DPS>'), 'NOT_NFSE');
    expectCode(() => parseNfse('<NFSe versao="1.02"><Signature/></NFSe>'), 'NOT_NFSE');
  });

  it('an Id that does not match the layout', () => {
    expectCode(() => parseNfse(edit(simplesMeEpp, 'Id="NFS3550', 'Id="XYZ3550')), 'INVALID_NFE');
  });

  it('a missing required field, with its path', () => {
    const error = expectCode(() => parseNfse(edit(simplesMeEpp, '<opSimpNac>3</opSimpNac>', '')), 'INVALID_NFE');

    expect(error.path).toBe('NFSe/infNFSe/DPS/infDPS/prest/regTrib/opSimpNac');
  });

  it('a value outside the layout', () => {
    expectCode(() => parseNfse(edit(simplesMeEpp, '<opSimpNac>3</opSimpNac>', '<opSimpNac>7</opSimpNac>')), 'INVALID_NFE');
    expectCode(() => parseNfse(edit(simplesMeEpp, '<vServ>2000.00</vServ>', '<vServ>2.000,00</vServ>')), 'INVALID_NFE');
    expectCode(() => parseNfse(edit(simplesMeEpp, '<cTribNac>010101</cTribNac>', '<cTribNac>1.01</cTribNac>')), 'INVALID_NFE');
  });

  it('unsafe XML before reading anything', () => {
    expectCode(() => parseNfse('<!DOCTYPE NFSe [<!ENTITY x SYSTEM "file:///etc/passwd">]><NFSe>&x;</NFSe>'), 'DOCTYPE_NOT_ALLOWED');
  });
});
