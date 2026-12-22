import { prune, type XmlElement } from './element.js';
import { NfeParseError } from './errors.js';
import type {
  IbsCbs,
  IbsCbsCalculation,
  IbsCbsRegularTaxation,
  IbsCbsShare,
  IbsCbsSimplesNacional,
  IbsCbsStandard,
  IbsCbsTotalShare,
  IbsCbsTotals,
} from './types.js';

/** The UB14k choice of NT 2025.002-RTC: at most one of these groups. */
const CALCULATION_GROUPS = ['gIBSCBS', 'gIBSCBSMono', 'gTransfCred', 'gAjusteCompet'] as const;

/** Reads `<det><imposto><IBSCBS>` (UB12). */
export function readIbsCbs(element: XmlElement): IbsCbs {
  return prune({
    cst: element.requireMatch('CST', /^\d{3}$/, 'a 3-digit code'),
    classificationCode: element.requireMatch('cClassTrib', /^\d{6}$/, 'a 6-digit code'),
    donationIndicator: element.optionalText('indDoacao'),
    calculation: readCalculation(element),
    simplesNacional: readSimplesNacional(element.child('gTribSN')),
  });
}

function readCalculation(element: XmlElement): IbsCbsCalculation | undefined {
  const present = CALCULATION_GROUPS.filter((name) => element.has(name));
  if (present.length > 1) {
    throw new NfeParseError(
      'INVALID_NFE',
      `<IBSCBS> may have only one of <${CALCULATION_GROUPS.join('>, <')}>, found <${present.join('> and <')}>.`,
      element.path,
    );
  }

  const [name] = present;
  if (name === undefined) return undefined;
  const group = element.requireChild(name);
  switch (name) {
    case 'gIBSCBS':
      return readStandard(group);
    case 'gIBSCBSMono':
      return prune({
        kind: 'monophasic',
        ibsAmount: group.decimal('vTotIBSMonoItem'),
        cbsAmount: group.decimal('vTotCBSMonoItem'),
      });
    case 'gTransfCred':
      return prune({
        kind: 'creditTransfer',
        period: group.optionalText('competApur'),
        ibsAmount: group.requireDecimal('vIBS'),
        cbsAmount: group.requireDecimal('vCBS'),
      });
    case 'gAjusteCompet':
      return {
        kind: 'competenceAdjustment',
        period: group.requireText('competApur'),
        ibsAmount: group.requireDecimal('vIBS'),
        cbsAmount: group.requireDecimal('vCBS'),
      };
  }
}

/** `<gIBSCBS>` (UB15). */
function readStandard(group: XmlElement): IbsCbsStandard {
  const baseReduction = group.child('gRedBC');
  const regular = group.child('gTribRegular');
  return prune({
    kind: 'standard',
    baseAmount: group.requireDecimal('vBC'),
    baseReduction: baseReduction && prune({ ibs: baseReduction.decimal('vRedBCIBS'), cbs: baseReduction.decimal('vRedBCCBS') }),
    ibsState: readShare(group.requireChild('gIBSUF'), 'pIBSUF', 'vIBSUF'),
    ibsMunicipal: readShare(group.requireChild('gIBSMun'), 'pIBSMun', 'vIBSMun'),
    ibsAmount: group.decimal('vIBS'),
    cbs: readShare(group.requireChild('gCBS'), 'pCBS', 'vCBS'),
    regularTaxation: regular && readRegularTaxation(regular),
  });
}

/** `<gIBSUF>` (UB17), `<gIBSMun>` (UB36) or `<gCBS>` (UB55). */
function readShare(group: XmlElement, rateTag: string, amountTag: string): IbsCbsShare {
  const deferral = group.child('gDif');
  const refund = group.child('gDevTrib');
  const reduction = group.child('gRed');
  return prune({
    rate: group.requireDecimal(rateTag),
    amount: group.requireDecimal(amountTag),
    deferral: deferral && { rate: deferral.requireDecimal('pDif'), amount: deferral.requireDecimal('vDif') },
    refund: refund && prune({ rate: refund.decimal('pDevTrib'), amount: refund.requireDecimal('vDevTrib') }),
    rateReduction: reduction && {
      reductionRate: reduction.requireDecimal('pRedAliq'),
      effectiveRate: reduction.requireDecimal('pAliqEfet'),
    },
  });
}

/** `<gTribRegular>` (UB68). */
function readRegularTaxation(group: XmlElement): IbsCbsRegularTaxation {
  return {
    cst: group.requireMatch('CSTReg', /^\d{3}$/, 'a 3-digit code'),
    classificationCode: group.requireMatch('cClassTribReg', /^\d{6}$/, 'a 6-digit code'),
    ibsStateRate: group.requireDecimal('pAliqEfetRegIBSUF'),
    ibsStateAmount: group.requireDecimal('vTribRegIBSUF'),
    ibsMunicipalRate: group.requireDecimal('pAliqEfetRegIBSMun'),
    ibsMunicipalAmount: group.requireDecimal('vTribRegIBSMun'),
    cbsRate: group.requireDecimal('pAliqEfetRegCBS'),
    cbsAmount: group.requireDecimal('vTribRegCBS'),
  };
}

/** `<gTribSN>` (UB115a, NT 2026.005). */
function readSimplesNacional(group: XmlElement | undefined): IbsCbsSimplesNacional | undefined {
  if (group === undefined) return undefined;
  const ibs = group.child('gIBSSN');
  const cbs = group.requireChild('gCBSSN');
  return prune({
    ibs: ibs && { rate: ibs.requireDecimal('pIBSSN'), amount: ibs.requireDecimal('vIBSSN') },
    cbs: { rate: cbs.requireDecimal('pCBSSN'), amount: cbs.requireDecimal('vCBSSN') },
  });
}

/** Reads `<total><IBSCBSTot>` (W34). */
export function readIbsCbsTotals(element: XmlElement): IbsCbsTotals {
  const ibs = element.child('gIBS');
  const cbs = element.child('gCBS');
  const monophasic = element.child('gMono');
  const creditReversal = element.child('gEstornoCred');
  const simplesNacional = element.child('gTribSN');
  return prune({
    baseAmount: element.decimal('vBCIBSCBS'),
    ibs: ibs && prune({
      state: readTotalShare(ibs.requireChild('gIBSUF'), 'vIBSUF'),
      municipal: readTotalShare(ibs.requireChild('gIBSMun'), 'vIBSMun'),
      amount: ibs.requireDecimal('vIBS'),
      presumedCredit: ibs.decimal('vCredPres'),
      presumedCreditSuspended: ibs.decimal('vCredPresCondSus'),
    }),
    cbs: cbs && prune({
      ...readTotalShare(cbs, 'vCBS'),
      presumedCredit: cbs.decimal('vCredPres'),
      presumedCreditSuspended: cbs.decimal('vCredPresCondSus'),
    }),
    monophasic: monophasic && prune({
      ibs: monophasic.decimal('vIBSMono'),
      cbs: monophasic.decimal('vCBSMono'),
      ibsWithheld: monophasic.decimal('vIBSMonoReten'),
      cbsWithheld: monophasic.decimal('vCBSMonoReten'),
      ibsPreviouslyWithheld: monophasic.decimal('vIBSMonoRet'),
      cbsPreviouslyWithheld: monophasic.decimal('vCBSMonoRet'),
    }),
    creditReversal: creditReversal && {
      ibs: creditReversal.requireDecimal('vIBSEstCred'),
      cbs: creditReversal.requireDecimal('vCBSEstCred'),
    },
    simplesNacional: simplesNacional && {
      ibs: simplesNacional.requireDecimal('vIBSSN'),
      cbs: simplesNacional.requireDecimal('vCBSSN'),
    },
  });
}

function readTotalShare(group: XmlElement, amountTag: string): IbsCbsTotalShare {
  return prune({
    deferral: group.decimal('vDif'),
    refund: group.decimal('vDevTrib'),
    amount: group.requireDecimal(amountTag),
  });
}
