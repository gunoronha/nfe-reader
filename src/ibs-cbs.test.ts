import { describe, expect, it } from 'vitest';
import { NfeParseError } from './errors.js';
import { readIbsCbs, readIbsCbsTotals } from './ibs-cbs.js';
import { readXml } from './xml.js';

const ibsCbs = (inner: string) => readIbsCbs(readXml(`<IBSCBS>${inner}</IBSCBS>`).element);
const totals = (inner: string) => readIbsCbsTotals(readXml(`<IBSCBSTot>${inner}</IBSCBSTot>`).element);

const head = '<CST>000</CST><cClassTrib>000001</cClassTrib>';
const share = (rate: string, value: string, extra = '') => `<${rate}>0.1000</${rate}>${extra}<${value}>1.00</${value}>`;
const standard = (inside = '', ufExtra = '') =>
  `<gIBSCBS><vBC>1000.00</vBC>${inside}<gIBSUF>${share('pIBSUF', 'vIBSUF', ufExtra)}</gIBSUF>` +
  `<gIBSMun>${share('pIBSMun', 'vIBSMun')}</gIBSMun><vIBS>2.00</vIBS><gCBS>${share('pCBS', 'vCBS')}</gCBS></gIBSCBS>`;

function invalidPath(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof NfeParseError && error.code === 'INVALID_NFE') return error.path;
    throw error;
  }
  throw new Error('expected INVALID_NFE, got no error');
}

describe('readIbsCbs (<IBSCBS>, UB12)', () => {
  it('reads CST, cClassTrib and indDoacao without a calculation group', () => {
    expect(ibsCbs(`${head}<indDoacao>1</indDoacao>`)).toEqual({
      cst: '000',
      classificationCode: '000001',
      donationIndicator: '1',
    });
  });

  it('reads deferral (gDif) and refund (gDevTrib)', () => {
    const result = ibsCbs(
      head + standard('', '<gDif><pDif>50.0000</pDif><vDif>0.50</vDif></gDif><gDevTrib><pDevTrib>20.0000</pDevTrib><vDevTrib>0.10</vDevTrib></gDevTrib>'),
    );

    expect(result.calculation).toMatchObject({
      kind: 'standard',
      ibsState: {
        rate: '0.1000',
        amount: '1.00',
        deferral: { rate: '50.0000', amount: '0.50' },
        refund: { rate: '20.0000', amount: '0.10' },
      },
    });
  });

  it('reads a refund without pDevTrib (optional in the layout)', () => {
    const result = ibsCbs(head + standard('', '<gDevTrib><vDevTrib>0.10</vDevTrib></gDevTrib>'));

    expect(result.calculation).toMatchObject({ ibsState: { refund: { amount: '0.10' } } });
  });

  it('reads the base reduction (gRedBC)', () => {
    const result = ibsCbs(head + standard('<gRedBC><vRedBCIBS>100.00</vRedBCIBS><vRedBCCBS>200.00</vRedBCCBS></gRedBC>'));

    expect(result.calculation).toMatchObject({ baseReduction: { ibs: '100.00', cbs: '200.00' } });
  });

  it('reads the regular taxation (gTribRegular)', () => {
    const regular =
      '<gTribRegular><CSTReg>000</CSTReg><cClassTribReg>000001</cClassTribReg>' +
      '<pAliqEfetRegIBSUF>0.1000</pAliqEfetRegIBSUF><vTribRegIBSUF>1.00</vTribRegIBSUF>' +
      '<pAliqEfetRegIBSMun>0.0000</pAliqEfetRegIBSMun><vTribRegIBSMun>0.00</vTribRegIBSMun>' +
      '<pAliqEfetRegCBS>0.9000</pAliqEfetRegCBS><vTribRegCBS>9.00</vTribRegCBS></gTribRegular>';
    const result = ibsCbs(head + standard().replace('</gIBSCBS>', `${regular}</gIBSCBS>`));

    expect(result.calculation).toMatchObject({
      regularTaxation: {
        cst: '000',
        classificationCode: '000001',
        ibsStateRate: '0.1000',
        ibsStateAmount: '1.00',
        ibsMunicipalRate: '0.0000',
        ibsMunicipalAmount: '0.00',
        cbsRate: '0.9000',
        cbsAmount: '9.00',
      },
    });
  });

  it('accepts a standard group without vIBS (older documents)', () => {
    const result = ibsCbs(head + standard().replace('<vIBS>2.00</vIBS>', ''));

    expect(result.calculation).toMatchObject({ kind: 'standard' });
    expect(result.calculation?.kind === 'standard' && result.calculation.ibsAmount).toBeUndefined();
  });

  it('reads the monophasic group totals (gIBSCBSMono)', () => {
    const result = ibsCbs(`<CST>620</CST><cClassTrib>620001</cClassTrib><gIBSCBSMono><vTotIBSMonoItem>5.00</vTotIBSMonoItem><vTotCBSMonoItem>7.00</vTotCBSMonoItem></gIBSCBSMono>`);

    expect(result.calculation).toEqual({ kind: 'monophasic', ibsAmount: '5.00', cbsAmount: '7.00' });
  });

  it('reads a credit transfer (gTransfCred)', () => {
    const result = ibsCbs(`${head}<gTransfCred><competApur>2027-01</competApur><vIBS>3.00</vIBS><vCBS>4.00</vCBS></gTransfCred>`);

    expect(result.calculation).toEqual({ kind: 'creditTransfer', period: '2027-01', ibsAmount: '3.00', cbsAmount: '4.00' });
  });

  it('reads a competence adjustment (gAjusteCompet)', () => {
    const result = ibsCbs(`${head}<gAjusteCompet><competApur>2027-01</competApur><vIBS>3.00</vIBS><vCBS>4.00</vCBS></gAjusteCompet>`);

    expect(result.calculation).toEqual({ kind: 'competenceAdjustment', period: '2027-01', ibsAmount: '3.00', cbsAmount: '4.00' });
  });

  it('reads gTribSN without gIBSSN (gIBSSN is optional)', () => {
    const result = ibsCbs(`${head}<gTribSN><gCBSSN><pCBSSN>3.9500</pCBSSN><vCBSSN>19.75</vCBSSN></gCBSSN></gTribSN>`);

    expect(result.simplesNacional).toEqual({ cbs: { rate: '3.9500', amount: '19.75' } });
  });

  it('reads the government purchase composition (gTribCompraGov)', () => {
    const gov =
      '<gTribCompraGov><pAliqIBSUF>0.1000</pAliqIBSUF><vTribIBSUF>1.00</vTribIBSUF>' +
      '<pAliqIBSMun>0.0000</pAliqIBSMun><vTribIBSMun>0.00</vTribIBSMun>' +
      '<pAliqCBS>0.9000</pAliqCBS><vTribCBS>9.00</vTribCBS></gTribCompraGov>';
    const result = ibsCbs(head + standard().replace('</gIBSCBS>', `${gov}</gIBSCBS>`));

    expect(result.calculation).toMatchObject({
      governmentPurchase: {
        ibsStateRate: '0.1000',
        ibsStateAmount: '1.00',
        ibsMunicipalRate: '0.0000',
        ibsMunicipalAmount: '0.00',
        cbsRate: '0.9000',
        cbsAmount: '9.00',
      },
    });
    expect(ibsCbs(head + standard()).calculation).not.toHaveProperty('governmentPurchase');
  });

  it('reads a credit reversal (gEstornoCred), with or without dPerda', () => {
    const reversal = '<gEstornoCred><vIBSEstCred>1.00</vIBSEstCred><vCBSEstCred>9.00</vCBSEstCred><dPerda>2027-01-31</dPerda></gEstornoCred>';

    expect(ibsCbs(head + standard() + reversal).creditReversal).toEqual({
      ibsAmount: '1.00',
      cbsAmount: '9.00',
      lossDate: '2027-01-31',
    });
    expect(ibsCbs(head + reversal.replace('<dPerda>2027-01-31</dPerda>', '')).creditReversal).toEqual({
      ibsAmount: '1.00',
      cbsAmount: '9.00',
    });
    expect(ibsCbs(head).creditReversal).toBeUndefined();
  });

  it('rejects a malformed dPerda', () => {
    const reversal = '<gEstornoCred><vIBSEstCred>1.00</vIBSEstCred><vCBSEstCred>9.00</vCBSEstCred><dPerda>31/01/2027</dPerda></gEstornoCred>';

    expect(invalidPath(() => ibsCbs(head + reversal))).toBe('IBSCBS/gEstornoCred/dPerda');
  });

  it('reads the presumed credit of the operation (gCredPresOper)', () => {
    const credit =
      '<gCredPresOper><vBCCredPres>500.00</vBCCredPres><cCredPres>04</cCredPres><xDecPag>Pagamento ao fornecedor declarado</xDecPag>' +
      '<gIBSCredPres><pCredPres>1.0000</pCredPres><vCredPres>5.00</vCredPres></gIBSCredPres>' +
      '<gCBSCredPres><pCredPres>2.0000</pCredPres><vCredPresCondSus>10.00</vCredPresCondSus></gCBSCredPres></gCredPresOper>';

    expect(ibsCbs(head + standard() + credit).presumedCredit).toEqual({
      kind: 'operation',
      baseAmount: '500.00',
      code: '04',
      paymentStatement: 'Pagamento ao fornecedor declarado',
      ibs: { rate: '1.0000', amount: '5.00' },
      cbs: { rate: '2.0000', suspendedAmount: '10.00' },
    });
  });

  it('reads the Zona Franca de Manaus presumed credit (gCredPresIBSZFM)', () => {
    const zfm = '<gCredPresIBSZFM><competApur>2027-01</competApur><tpCredPresIBSZFM>2</tpCredPresIBSZFM><vCredPresIBSZFM>75.00</vCredPresIBSZFM></gCredPresIBSZFM>';

    expect(ibsCbs(head + zfm).presumedCredit).toEqual({
      kind: 'freeTradeZone',
      period: '2027-01',
      classification: '2',
      amount: '75.00',
    });
  });

  it('rejects both presumed credit groups at once', () => {
    const operation = '<gCredPresOper><vBCCredPres>500.00</vBCCredPres><cCredPres>04</cCredPres></gCredPresOper>';
    const zfm = '<gCredPresIBSZFM><competApur>2027-01</competApur><tpCredPresIBSZFM>2</tpCredPresIBSZFM><vCredPresIBSZFM>75.00</vCredPresIBSZFM></gCredPresIBSZFM>';

    expect(invalidPath(() => ibsCbs(head + operation + zfm))).toBe('IBSCBS');
  });

  it('requires exactly one of vCredPres and vCredPresCondSus in a presumed credit share', () => {
    const share = (inner: string) =>
      `${head}<gCredPresOper><vBCCredPres>500.00</vBCCredPres><cCredPres>04</cCredPres><gIBSCredPres><pCredPres>1.0000</pCredPres>${inner}</gIBSCredPres></gCredPresOper>`;

    expect(invalidPath(() => ibsCbs(share('<vCredPres>5.00</vCredPres><vCredPresCondSus>5.00</vCredPresCondSus>')))).toBe(
      'IBSCBS/gCredPresOper/gIBSCredPres',
    );
    expect(invalidPath(() => ibsCbs(share('')))).toBe('IBSCBS/gCredPresOper/gIBSCredPres');
  });

  it('rejects more than one calculation group', () => {
    const transfer = '<gTransfCred><vIBS>3.00</vIBS><vCBS>4.00</vCBS></gTransfCred>';

    expect(invalidPath(() => ibsCbs(head + standard() + transfer))).toBe('IBSCBS');
  });

  it('rejects a missing required field with its path', () => {
    expect(invalidPath(() => ibsCbs('<cClassTrib>000001</cClassTrib>'))).toBe('IBSCBS/CST');
    expect(invalidPath(() => ibsCbs(head + standard().replace('<vBC>1000.00</vBC>', '')))).toBe('IBSCBS/gIBSCBS/vBC');
    expect(invalidPath(() => ibsCbs(head + standard().replace('<vCBS>1.00</vCBS>', '')))).toBe('IBSCBS/gIBSCBS/gCBS/vCBS');
  });

  it('rejects malformed codes', () => {
    expect(invalidPath(() => ibsCbs('<CST>0</CST><cClassTrib>000001</cClassTrib>'))).toBe('IBSCBS/CST');
    expect(invalidPath(() => ibsCbs('<CST>000</CST><cClassTrib>1</cClassTrib>'))).toBe('IBSCBS/cClassTrib');
  });
});

describe('readIbsCbsTotals (<IBSCBSTot>, W34)', () => {
  it('reads monophasic totals (gMono) and credit reversal (gEstornoCred)', () => {
    const result = totals(
      '<gMono><vIBSMono>1.00</vIBSMono><vCBSMono>2.00</vCBSMono><vIBSMonoReten>3.00</vIBSMonoReten>' +
        '<vCBSMonoReten>4.00</vCBSMonoReten><vIBSMonoRet>5.00</vIBSMonoRet><vCBSMonoRet>6.00</vCBSMonoRet></gMono>' +
        '<gEstornoCred><vIBSEstCred>7.00</vIBSEstCred><vCBSEstCred>8.00</vCBSEstCred></gEstornoCred>',
    );

    expect(result).toEqual({
      monophasic: {
        ibs: '1.00',
        cbs: '2.00',
        ibsWithheld: '3.00',
        cbsWithheld: '4.00',
        ibsPreviouslyWithheld: '5.00',
        cbsPreviouslyWithheld: '6.00',
      },
      creditReversal: { ibs: '7.00', cbs: '8.00' },
    });
  });

  it('accepts an empty group', () => {
    expect(totals('')).toEqual({});
  });

  it('rejects a gIBS without its amount', () => {
    const ibs = '<gIBS><gIBSUF><vIBSUF>1.00</vIBSUF></gIBSUF><gIBSMun><vIBSMun>0.00</vIBSMun></gIBSMun></gIBS>';

    expect(invalidPath(() => totals(ibs))).toBe('IBSCBSTot/gIBS/vIBS');
  });
});
