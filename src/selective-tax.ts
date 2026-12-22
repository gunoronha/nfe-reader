import { prune, type XmlElement } from './element.js';
import type { SelectiveTax, SelectiveTaxCalculation } from './types.js';

/**
 * Reads `<det><imposto><IS>` (UB01).
 *
 * NT 2026.013-RTC moved the calculation into `<gIS>` (production from 2027-02-02). Earlier documents,
 * in the NT 2025.002-RTC layout, carry `vBCIS`, `pIS`, `adRemIS`, `uTrib`, `qTrib` and `vIS` directly
 * under `<IS>`; both read the same way.
 */
export function readSelectiveTax(element: XmlElement): SelectiveTax {
  const group = element.child('gIS') ?? (element.has('vBCIS') ? element : undefined);
  return prune({
    cst: element.requireMatch('CSTIS', /^\d{3}$/, 'a 3-digit code'),
    classificationCode: element.requireMatch('cClassTribIS', /^\d{6}$/, 'a 6-digit code'),
    calculation: group && readCalculation(group),
  });
}

/** `<gIS>` (UB04), or the same fields directly under `<IS>` in the earlier layout. */
function readCalculation(group: XmlElement): SelectiveTaxCalculation {
  const alcohol = group.child('gInfAlcool');
  const reduction = group.child('gRed');
  const regular = group.child('gTribRegular');
  return prune({
    baseAmount: group.requireDecimal('vBCIS'),
    rate: group.requireDecimal('pIS'),
    specificRate: group.decimal('adRemIS'),
    unit: group.optionalText('uTrib'),
    quantity: group.decimal('qTrib'),
    amount: group.requireDecimal('vIS'),
    alcohol: alcohol && prune({
      content: alcohol.requireDecimal('pAlcool'),
      previousYearVolume: alcohol.decimal('vTotalAlcoolFornecido'),
    }),
    rateReduction: reduction && {
      reductionRate: reduction.requireDecimal('pRedAliqIS'),
      effectiveRate: reduction.requireDecimal('pAliqEfetIS'),
    },
    regularTaxation: regular && prune({
      cst: regular.requireMatch('CSTRegIS', /^\d{3}$/, 'a 3-digit code'),
      classificationCode: regular.requireMatch('cClassTribRegIS', /^\d{6}$/, 'a 6-digit code'),
      effectiveRate: regular.requireDecimal('pAliqEfetRegIS'),
      specificRate: regular.decimal('adRemRegIS'),
      amount: regular.requireDecimal('vTribRegIS'),
    }),
  });
}
