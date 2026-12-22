import { describe, expect, it } from 'vitest';
import { NfeParseError } from './errors.js';
import { readSelectiveTax } from './selective-tax.js';
import { readXml } from './xml.js';

const selectiveTax = (inner: string) => readSelectiveTax(readXml(`<IS>${inner}</IS>`).element);

const head = '<CSTIS>000</CSTIS><cClassTribIS>000001</cClassTribIS>';

function invalidPath(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (error) {
    if (error instanceof NfeParseError && error.code === 'INVALID_NFE') return error.path;
    throw error;
  }
  throw new Error('expected INVALID_NFE, got no error');
}

describe('readSelectiveTax (<IS>, UB01)', () => {
  it('reads CST and cClassTrib without a calculation', () => {
    expect(selectiveTax(head)).toEqual({ cst: '000', classificationCode: '000001' });
  });

  it('reads the NT 2026.013 layout, with the calculation inside <gIS>', () => {
    const gIS =
      '<gIS><vBCIS>1000.00</vBCIS><gInfAlcool><pAlcool>4.5</pAlcool><vTotalAlcoolFornecido>12000.00</vTotalAlcoolFornecido></gInfAlcool>' +
      '<pIS>5.0000</pIS><gRed><pRedAliqIS>20.0000</pRedAliqIS><pAliqEfetIS>4.0000</pAliqEfetIS></gRed><vIS>40.00</vIS>' +
      '<gTribRegular><CSTRegIS>000</CSTRegIS><cClassTribRegIS>000001</cClassTribRegIS><pAliqEfetRegIS>5.0000</pAliqEfetRegIS><vTribRegIS>50.00</vTribRegIS></gTribRegular></gIS>';

    expect(selectiveTax(head + gIS)).toEqual({
      cst: '000',
      classificationCode: '000001',
      calculation: {
        baseAmount: '1000.00',
        rate: '5.0000',
        amount: '40.00',
        alcohol: { content: '4.5', previousYearVolume: '12000.00' },
        rateReduction: { reductionRate: '20.0000', effectiveRate: '4.0000' },
        regularTaxation: { cst: '000', classificationCode: '000001', effectiveRate: '5.0000', amount: '50.00' },
      },
    });
  });

  it('reads the specific rate per unit (cigarettes)', () => {
    const gIS = '<gIS><vBCIS>300.00</vBCIS><pIS>10.0000</pIS><adRemIS>1.5000</adRemIS><uTrib>20UN</uTrib><qTrib>20.0000</qTrib><vIS>60.00</vIS></gIS>';

    expect(selectiveTax(head + gIS).calculation).toEqual({
      baseAmount: '300.00',
      rate: '10.0000',
      specificRate: '1.5000',
      unit: '20UN',
      quantity: '20.0000',
      amount: '60.00',
    });
  });

  it('reads the earlier NT 2025.002 layout, with the fields directly under <IS>', () => {
    const legacy = `${head}<vBCIS>1000.00</vBCIS><pIS>5.0000</pIS><vIS>50.00</vIS>`;

    expect(selectiveTax(legacy).calculation).toEqual({ baseAmount: '1000.00', rate: '5.0000', amount: '50.00' });
  });

  it('rejects a calculation without vIS, with its path', () => {
    expect(invalidPath(() => selectiveTax(`${head}<gIS><vBCIS>1000.00</vBCIS><pIS>5.0000</pIS></gIS>`))).toBe('IS/gIS/vIS');
    expect(invalidPath(() => selectiveTax(`${head}<vBCIS>1000.00</vBCIS><pIS>5.0000</pIS>`))).toBe('IS/vIS');
  });

  it('rejects malformed codes', () => {
    expect(invalidPath(() => selectiveTax('<CSTIS>1</CSTIS><cClassTribIS>000001</cClassTribIS>'))).toBe('IS/CSTIS');
    expect(invalidPath(() => selectiveTax('<CSTIS>000</CSTIS>'))).toBe('IS/cClassTribIS');
  });
});
