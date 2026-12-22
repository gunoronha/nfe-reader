import { prune, type XmlElement } from './element.js';
import { NfeParseError } from './errors.js';
import { readIbsCbs } from './ibs-cbs.js';
import { readSelectiveTax } from './selective-tax.js';
import type { Icms, Ipi, Item, PisCofins } from './types.js';

const MAX_ITEMS = 990;

/** Reads one `<det>`. */
export function readItem(det: XmlElement): Item {
  const prod = det.requireChild('prod');
  const taxes = det.requireChild('imposto');
  const selectiveTax = taxes.child('IS');
  const ibsCbs = taxes.child('IBSCBS');
  return prune({
    itemNumber: readItemNumber(det),
    productCode: prod.requireText('cProd'),
    description: prod.requireText('xProd'),
    ncm: prod.requireMatch('NCM', /^(\d{2}|\d{8})$/, 'an NCM code with 8 digits (or 00)'),
    cfop: prod.requireMatch('CFOP', /^\d{4}$/, 'a 4-digit CFOP'),
    unit: prod.requireText('uCom'),
    quantity: prod.requireDecimal('qCom'),
    unitPrice: prod.requireDecimal('vUnCom'),
    totalPrice: prod.requireDecimal('vProd'),
    freight: prod.decimal('vFrete'),
    insurance: prod.decimal('vSeg'),
    discount: prod.decimal('vDesc'),
    otherCharges: prod.decimal('vOutro'),
    simplesNacionalActivityCode: prod.optionalText('cAtivSN'),
    taxes: prune({
      icms: readIcms(taxes.child('ICMS')),
      ipi: readIpi(taxes.child('IPI')),
      pis: readPisCofins(taxes.child('PIS'), 'pPIS', 'vPIS'),
      cofins: readPisCofins(taxes.child('COFINS'), 'pCOFINS', 'vCOFINS'),
      selectiveTax: selectiveTax && readSelectiveTax(selectiveTax),
      ibsCbs: ibsCbs && readIbsCbs(ibsCbs),
    }),
  });
}

function readItemNumber(det: XmlElement): number {
  const text = det.requireAttribute('nItem');
  const value = /^[1-9]\d{0,2}$/.test(text) ? Number(text) : 0;
  if (value < 1 || value > MAX_ITEMS) {
    throw det.invalid('@nItem', `nItem must be an integer from 1 to ${MAX_ITEMS}.`);
  }
  return value;
}

/** The only taxation group inside `<ICMS>`, `<PIS>`, `<COFINS>`, or one of `names` for `<IPI>`. */
function taxationGroup(element: XmlElement, names?: readonly string[]): [string, XmlElement] {
  const found = element.childNames().filter((name) => names === undefined || names.includes(name));
  const [name] = found;
  if (name === undefined || found.length > 1) {
    const what = found.length === 0 ? 'none' : `<${found.join('>, <')}>`;
    const parent = element.path.split('/').pop() ?? element.path;
    throw new NfeParseError('INVALID_NFE', `Expected exactly one taxation group inside <${parent}>, found ${what}.`, element.path);
  }
  return [name, element.requireChild(name)];
}

/** `<ICMS>` (N01). */
function readIcms(element: XmlElement | undefined): Icms | undefined {
  if (element === undefined) return undefined;
  const [group, icms] = taxationGroup(element);
  return prune({
    group,
    origin: icms.optionalText('orig'),
    cst: icms.optionalText('CST'),
    csosn: icms.optionalText('CSOSN'),
    baseAmount: icms.decimal('vBC'),
    rate: icms.decimal('pICMS'),
    amount: icms.decimal('vICMS'),
    stBaseAmount: icms.decimal('vBCST'),
    stAmount: icms.decimal('vICMSST'),
    simplesNacionalCreditRate: icms.decimal('pCredSN'),
    simplesNacionalCreditAmount: icms.decimal('vCredICMSSN'),
  });
}

/** `<IPI>` (O01): `<IPITrib>` or `<IPINT>`, next to `cEnq` and other fields. */
function readIpi(element: XmlElement | undefined): Ipi | undefined {
  if (element === undefined) return undefined;
  const [group, ipi] = taxationGroup(element, ['IPITrib', 'IPINT']);
  return prune({
    group,
    cst: ipi.optionalText('CST'),
    baseAmount: ipi.decimal('vBC'),
    rate: ipi.decimal('pIPI'),
    amount: ipi.decimal('vIPI'),
  });
}

/** `<PIS>` (Q01) or `<COFINS>` (S01). */
function readPisCofins(element: XmlElement | undefined, rateTag: string, amountTag: string): PisCofins | undefined {
  if (element === undefined) return undefined;
  const [group, tax] = taxationGroup(element);
  return prune({
    group,
    cst: tax.optionalText('CST'),
    baseAmount: tax.decimal('vBC'),
    rate: tax.decimal(rateTag),
    amount: tax.decimal(amountTag),
  });
}
