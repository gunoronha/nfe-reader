import { preview, prune, type XmlElement } from './element.js';
import { NfeParseError } from './errors.js';
import { readIbsCbsTotals } from './ibs-cbs.js';
import { readItem } from './items.js';
import type {
  Address,
  AuthorizationProtocol,
  BrazilianTaxId,
  GovernmentPurchase,
  IbsCbsRegimeType,
  IcmsTotals,
  Issuer,
  Nfe,
  Recipient,
  RecipientTaxId,
  TaxRegimeCode,
  Totals,
} from './types.js';
import { readXml, type ReadXmlOptions } from './xml.js';

export type ParseNfeOptions = ReadXmlOptions;

const TAX_REGIME_CODES: readonly TaxRegimeCode[] = ['1', '2', '3', '4'];
const IBS_CBS_REGIME_TYPES: readonly IbsCbsRegimeType[] = ['1', '2', '3', '4'];
/** Digits and uppercase letters: CNPJ and access keys became alphanumeric in NT 2026.004. */
const CNPJ = /^[0-9A-Z]{14}$/;
const CPF = /^\d{11}$/;
const ACCESS_KEY_ID = /^NFe([0-9A-Z]{44})$/;
const ACCESS_KEY = /^[0-9A-Z]{44}$/;

/**
 * Reads an NF-e (modelo 55) XML into a typed object.
 *
 * Accepts the authorized document (`<nfeProc>`, with the protocol) or the bare `<NFe>`, as a string
 * or as UTF-8 bytes. Monetary values are kept as exact decimal strings. The input is treated as
 * untrusted: size limit, no DTD (no entity expansion, no XXE) and strict well-formedness.
 *
 * @throws {NfeParseError} when the input is unsafe, not well-formed, not an NF-e modelo 55, or
 *   missing a required field. `error.code` says which; `error.path` points at the tag.
 * @throws {RangeError} when `options.maxBytes` is not a positive integer.
 */
export function parseNfe(input: string | Uint8Array, options: ParseNfeOptions = {}): Nfe {
  const root = readXml(input, options);

  let nfe: XmlElement | undefined;
  let protocol: XmlElement | undefined;
  if (root.name === 'nfeProc') {
    nfe = root.element.child('NFe');
    protocol = root.element.child('protNFe');
  } else if (root.name === 'NFe') {
    nfe = root.element;
  } else {
    throw new NfeParseError('NOT_NFE', `Expected an <nfeProc> or <NFe> root element, found <${root.name}>.`);
  }

  const infNFe = nfe?.child('infNFe');
  if (infNFe === undefined) {
    throw new NfeParseError('NOT_NFE', `<${root.name}> does not contain <NFe><infNFe>.`, root.name);
  }

  const id = infNFe.requireAttribute('Id');
  const accessKey = ACCESS_KEY_ID.exec(id)?.[1];
  if (accessKey === undefined) {
    throw infNFe.invalid('@Id', 'The infNFe Id must be "NFe" followed by the 44-character access key.');
  }

  const ide = infNFe.requireChild('ide');
  const model = ide.requireText('mod');
  if (model !== '55') {
    throw new NfeParseError('UNSUPPORTED_MODEL', `This is a modelo ${model} document; only NF-e modelo 55 is supported.`, `${ide.path}/mod`);
  }

  const items = infNFe.children('det');
  if (items.length === 0) throw infNFe.invalid('det', 'An NF-e must have at least one <det> item.');
  const recipient = infNFe.child('dest');
  const governmentPurchase = ide.child('gCompraGov');

  return prune({
    accessKey,
    layoutVersion: infNFe.requireAttribute('versao'),
    model,
    series: ide.requireText('serie'),
    number: ide.requireText('nNF'),
    issuedAt: ide.requireText('dhEmi'),
    operationNature: ide.requireText('natOp'),
    operationType: ide.requireOneOf('tpNF', ['0', '1']),
    purpose: ide.requireText('finNFe'),
    environment: ide.requireOneOf('tpAmb', ['1', '2']),
    governmentPurchase: governmentPurchase && readGovernmentPurchase(governmentPurchase),
    issuer: readIssuer(infNFe.requireChild('emit')),
    recipient: recipient && readRecipient(recipient),
    items: items.map(readItem),
    totals: readTotals(infNFe.requireChild('total')),
    protocol: protocol && readProtocol(protocol.requireChild('infProt'), accessKey),
  });
}

/** `<ide><gCompraGov>` (BB01). */
function readGovernmentPurchase(group: XmlElement): GovernmentPurchase {
  const previousDocumentKeys = group.texts('refDFeAnt');
  for (const key of previousDocumentKeys) {
    if (!ACCESS_KEY.test(key)) {
      throw group.invalid('refDFeAnt', `<refDFeAnt> must be a 44-character access key, found ${preview(key)}.`);
    }
  }
  return {
    entityType: group.requireMatch('tpEnteGov', /^\d$/, 'a 1-digit code'),
    rateReduction: group.requireDecimal('pRedutor'),
    operationType: group.requireMatch('tpOperGov', /^\d$/, 'a 1-digit code'),
    previousDocumentKeys,
  };
}

function readIssuer(emit: XmlElement): Issuer {
  return prune({
    taxId: readBrazilianTaxId(emit),
    name: emit.requireText('xNome'),
    tradeName: emit.optionalText('xFant'),
    stateRegistration: emit.optionalText('IE'),
    address: readAddress(emit.requireChild('enderEmit')),
    taxRegimeCode: emit.requireOneOf('CRT', TAX_REGIME_CODES),
    ibsCbsRegimeType: emit.oneOf('tpRegimeIBSCBS', IBS_CBS_REGIME_TYPES),
  });
}

function readRecipient(dest: XmlElement): Recipient {
  const address = dest.child('enderDest');
  return prune({
    taxId: readRecipientTaxId(dest),
    name: dest.optionalText('xNome'),
    stateRegistration: dest.optionalText('IE'),
    address: address && readAddress(address),
  });
}

/** `<CNPJ>` or `<CPF>`, never both. */
function findBrazilianTaxId(element: XmlElement): BrazilianTaxId | undefined {
  if (element.has('CNPJ') && element.has('CPF')) {
    throw element.invalid('CPF', `<${element.path.split('/').pop() ?? ''}> must have <CNPJ> or <CPF>, not both.`);
  }
  const cnpj = element.match('CNPJ', CNPJ, 'a CNPJ with 14 digits or uppercase letters, without punctuation');
  if (cnpj !== undefined) return { type: 'CNPJ', value: cnpj };
  const cpf = element.match('CPF', CPF, 'a CPF with 11 digits, without punctuation');
  if (cpf !== undefined) return { type: 'CPF', value: cpf };
  return undefined;
}

function readBrazilianTaxId(emit: XmlElement): BrazilianTaxId {
  const taxId = findBrazilianTaxId(emit);
  if (taxId === undefined) throw emit.invalid('CNPJ', 'Missing required field <CNPJ> or <CPF> in <emit>.');
  return taxId;
}

function readRecipientTaxId(dest: XmlElement): RecipientTaxId | undefined {
  const taxId = findBrazilianTaxId(dest);
  if (taxId !== undefined) return taxId;
  const foreign = dest.text('idEstrangeiro');
  return foreign === undefined ? undefined : { type: 'FOREIGN', value: foreign };
}

function readAddress(address: XmlElement): Address {
  return {
    cityCode: address.requireText('cMun'),
    cityName: address.requireText('xMun'),
    state: address.requireText('UF'),
  };
}

function readTotals(total: XmlElement): Totals {
  const ibsCbs = total.child('IBSCBSTot');
  return prune({
    icms: readIcmsTotals(total.requireChild('ICMSTot')),
    selectiveTax: total.child('ISTot')?.requireDecimal('vIS'),
    ibsCbs: ibsCbs && readIbsCbsTotals(ibsCbs),
    totalWithIbsCbsIs: total.decimal('vNFTot'),
  });
}

function readIcmsTotals(totals: XmlElement): IcmsTotals {
  return prune({
    icmsBase: totals.decimal('vBC'),
    icms: totals.decimal('vICMS'),
    icmsRelief: totals.decimal('vICMSDeson'),
    fcp: totals.decimal('vFCP'),
    icmsStBase: totals.decimal('vBCST'),
    icmsSt: totals.decimal('vST'),
    fcpSt: totals.decimal('vFCPST'),
    fcpStWithheld: totals.decimal('vFCPSTRet'),
    products: totals.requireDecimal('vProd'),
    freight: totals.decimal('vFrete'),
    insurance: totals.decimal('vSeg'),
    discount: totals.decimal('vDesc'),
    importTax: totals.decimal('vII'),
    ipi: totals.decimal('vIPI'),
    ipiReturned: totals.decimal('vIPIDevol'),
    pis: totals.decimal('vPIS'),
    cofins: totals.decimal('vCOFINS'),
    otherCharges: totals.decimal('vOutro'),
    invoiceTotal: totals.requireDecimal('vNF'),
    approximateTaxes: totals.decimal('vTotTrib'),
  });
}

function readProtocol(infProt: XmlElement, accessKey: string): AuthorizationProtocol {
  const protocolKey = infProt.requireText('chNFe');
  if (protocolKey !== accessKey) {
    throw infProt.invalid('chNFe', `The protocol is for access key ${preview(protocolKey)}, not for this NF-e (${accessKey}).`);
  }
  return prune({
    accessKey,
    receivedAt: infProt.requireText('dhRecbto'),
    protocolNumber: infProt.optionalText('nProt'),
    statusCode: infProt.requireText('cStat'),
    statusMessage: infProt.requireText('xMotivo'),
  });
}
