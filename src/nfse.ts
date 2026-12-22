import { prune, type XmlElement } from './element.js';
import { NfeParseError } from './errors.js';
import type {
  IbsCbsSimplesAssessment,
  Nfse,
  NfseAmounts,
  NfseIbsCbs,
  NfseIbsCbsCalculated,
  NfseIbsCbsDeclared,
  NfseIssuer,
  NfsePartyTaxId,
  NfseProvider,
  NfseRate,
  NfseService,
  NfseTaker,
  SimplesNacionalStatus,
} from './nfse-types.js';
import { findBrazilianTaxId, readBrazilianTaxId } from './tax-id.js';
import { readXml, type ReadXmlOptions, type XmlRoot } from './xml.js';

/** `infNFSe@Id` (XSD 1.02, TSIdNFSe): "NFS" + the 50-character access key. */
const ACCESS_KEY_ID = /^NFS([0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9])$/;
const SIMPLES_NACIONAL_STATUS: readonly SimplesNacionalStatus[] = ['1', '2', '3', '4'];
const IBS_CBS_SIMPLES_ASSESSMENT: readonly IbsCbsSimplesAssessment[] = ['1', '2', '3'];

/**
 * Reads an NFS-e of the national standard (NFS-e Nacional, root `<NFSe>`, leiaute 1.02) into a typed
 * object. Municipal layouts (ABRASF and others) are not supported. Same input checks as
 * {@link parseNfe}: size limit, no DTD, strict well-formedness, UTF-8.
 *
 * @throws {NfeParseError} `NOT_NFSE` when the root is not `<NFSe>`; the other codes as in parseNfe.
 */
export function parseNfse(input: string | Uint8Array, options: ReadXmlOptions = {}): Nfse {
  return readNfse(readXml(input, options));
}

/** Reads an already parsed `<NFSe>` document. */
export function readNfse(root: XmlRoot): Nfse {
  if (root.name !== 'NFSe') {
    throw new NfeParseError('NOT_NFSE', `Expected an <NFSe> root element (NFS-e Nacional), found <${root.name}>.`);
  }
  const infNFSe = root.element.child('infNFSe');
  const infDPS = infNFSe?.child('DPS')?.child('infDPS');
  if (infNFSe === undefined || infDPS === undefined) {
    throw new NfeParseError('NOT_NFSE', '<NFSe> does not contain <infNFSe> with <DPS><infDPS>.', root.name);
  }

  const accessKey = ACCESS_KEY_ID.exec(infNFSe.requireAttribute('Id'))?.[1];
  if (accessKey === undefined) {
    throw infNFSe.invalid('@Id', 'The infNFSe Id must be "NFS" followed by the 50-character access key.');
  }

  const issuerRole = infDPS.requireOneOf('tpEmit', ['1', '2', '3']);
  const issuer = readIssuer(infNFSe.requireChild('emit'));
  const taker = infDPS.child('toma');
  return prune({
    accessKey,
    layoutVersion: root.element.requireAttribute('versao'),
    number: infNFSe.requireMatch('nNFSe', /^\d{1,13}$/, 'a number with up to 13 digits'),
    statusCode: infNFSe.requireText('cStat'),
    processedAt: infNFSe.requireText('dhProc'),
    issuedAt: infDPS.requireText('dhEmi'),
    competenceDate: infDPS.requireMatch('dCompet', /^\d{4}-\d{2}-\d{2}$/, 'a date in the format AAAA-MM-DD'),
    environment: infDPS.requireOneOf('tpAmb', ['1', '2']),
    issuerRole,
    purpose: infDPS.match('finNFSe', /^\d$/, 'a 1-digit code'),
    issuer,
    provider: readProvider(infDPS.requireChild('prest'), issuerRole === '1' ? issuer.name : undefined),
    taker: taker && readTaker(taker),
    service: readService(infDPS.requireChild('serv').requireChild('cServ')),
    amounts: readAmounts(infDPS.requireChild('valores'), infNFSe.requireChild('valores')),
    ibsCbs: readIbsCbs(infDPS.child('IBSCBS'), infNFSe.child('IBSCBS')),
  });
}

/** `<CNPJ>`, `<CPF>` or `<NIF>`. */
function findPartyTaxId(element: XmlElement): NfsePartyTaxId | undefined {
  const brazilian = findBrazilianTaxId(element);
  if (brazilian !== undefined) return brazilian;
  const nif = element.optionalText('NIF');
  return nif === undefined ? undefined : { type: 'FOREIGN', value: nif };
}

/** `<infNFSe><emit>`. */
function readIssuer(emit: XmlElement): NfseIssuer {
  const address = emit.requireChild('enderNac');
  return prune({
    taxId: readBrazilianTaxId(emit),
    name: emit.requireText('xNome'),
    tradeName: emit.optionalText('xFant'),
    municipalRegistration: emit.optionalText('IM'),
    address: { cityCode: address.requireText('cMun'), state: address.requireText('UF') },
  });
}

/** `<infDPS><prest>`. When the provider issued the note, its name is only in `<emit>`. */
function readProvider(prest: XmlElement, issuerName: string | undefined): NfseProvider {
  const regime = prest.requireChild('regTrib');
  return prune({
    taxId: findPartyTaxId(prest),
    name: prest.optionalText('xNome') ?? issuerName,
    municipalRegistration: prest.optionalText('IM'),
    simplesNacionalStatus: regime.requireOneOf('opSimpNac', SIMPLES_NACIONAL_STATUS),
    simplesNacionalAssessment: regime.oneOf('regApTribSN', ['1', '2', '3']),
    ibsCbsSimplesAssessment: regime.oneOf('regApIBSCBSSN', IBS_CBS_SIMPLES_ASSESSMENT),
    specialRegime: regime.requireMatch('regEspTrib', /^\d$/, 'a 1-digit code'),
  });
}

/** `<infDPS><toma>`. */
function readTaker(toma: XmlElement): NfseTaker {
  return prune({ taxId: findPartyTaxId(toma), name: toma.optionalText('xNome') });
}

/** `<infDPS><serv><cServ>`. */
function readService(cServ: XmlElement): NfseService {
  return prune({
    nationalCode: cServ.requireMatch('cTribNac', /^\d{6}$/, 'a 6-digit code'),
    municipalCode: cServ.match('cTribMun', /^\d{3}$/, 'a 3-digit code'),
    nbsCode: cServ.match('cNBS', /^\d{9}$/, 'a 9-digit code'),
    description: cServ.requireText('xDescServ'),
  });
}

/** `<infDPS><valores>` (service, discounts) and `<infNFSe><valores>` (ISSQN, net). */
function readAmounts(declared: XmlElement, generated: XmlElement): NfseAmounts {
  const discounts = declared.child('vDescCondIncond');
  return prune({
    service: declared.requireChild('vServPrest').requireDecimal('vServ'),
    unconditionalDiscount: discounts?.decimal('vDescIncond'),
    conditionalDiscount: discounts?.decimal('vDescCond'),
    issqnBase: generated.decimal('vBC'),
    issqnRate: generated.decimal('pAliqAplic'),
    issqn: generated.decimal('vISSQN'),
    totalWithheld: generated.decimal('vTotalRet'),
    net: generated.requireDecimal('vLiq'),
  });
}

function readIbsCbs(declared: XmlElement | undefined, calculated: XmlElement | undefined): NfseIbsCbs | undefined {
  if (declared === undefined && calculated === undefined) return undefined;
  return prune({
    declared: declared && readDeclared(declared),
    calculated: calculated && readCalculated(calculated),
  });
}

/** `<infDPS><IBSCBS>`. */
function readDeclared(group: XmlElement): NfseIbsCbsDeclared {
  const trib = group.requireChild('valores').requireChild('trib');
  const details = trib.child('gIBSCBS');
  const regular = details?.child('gTribRegular');
  const deferral = details?.child('gDif');
  return prune({
    cst: trib.requireMatch('CST', /^\d{3}$/, 'a 3-digit code'),
    classificationCode: trib.requireMatch('cClassTrib', /^\d{6}$/, 'a 6-digit code'),
    finalConsumer: group.optionalText('indFinal'),
    operationIndicator: group.optionalText('cIndOp'),
    presumedCreditCode: details?.optionalText('cCredPres'),
    regularTaxation: regular && {
      cst: regular.requireMatch('CSTReg', /^\d{3}$/, 'a 3-digit code'),
      classificationCode: regular.requireMatch('cClassTribReg', /^\d{6}$/, 'a 6-digit code'),
    },
    deferral: deferral && {
      ibsStateRate: deferral.requireDecimal('pDifUF'),
      ibsMunicipalRate: deferral.requireDecimal('pDifMun'),
      cbsRate: deferral.requireDecimal('pDifCBS'),
    },
  });
}

/** `<infNFSe><IBSCBS>`. */
function readCalculated(group: XmlElement): NfseIbsCbsCalculated {
  const rates = group.child('valores');
  const totals = group.requireChild('totCIBS');
  const ibs = totals.child('gIBS');
  const cbs = totals.child('gCBS');
  const regular = totals.child('gTribRegular');
  const government = totals.child('gTribCompraGov');
  return prune({
    localityCode: group.optionalText('cLocalidadeIncid'),
    governmentReduction: group.decimal('pRedutor'),
    rates: rates && prune({
      baseAmount: rates.decimal('vBC'),
      ibsState: readRate(rates.requireChild('uf'), 'pIBSUF', 'pRedAliqUF', 'pAliqEfetUF'),
      ibsMunicipal: readRate(rates.requireChild('mun'), 'pIBSMun', 'pRedAliqMun', 'pAliqEfetMun'),
      cbs: readRate(rates.requireChild('fed'), 'pCBS', 'pRedAliqCBS', 'pAliqEfetCBS'),
    }),
    invoiceTotal: totals.requireDecimal('vTotNF'),
    ibs: ibs && prune({
      amount: ibs.requireDecimal('vIBSTot'),
      state: readTotalShare(ibs.requireChild('gIBSUFTot'), 'vIBSUF', 'vDifUF'),
      municipal: readTotalShare(ibs.requireChild('gIBSMunTot'), 'vIBSMun', 'vDifMun'),
      presumedCredit: readPresumedCredit(ibs.child('gIBSCredPres'), 'pCredPresIBS', 'vCredPresIBS'),
    }),
    cbs: cbs && prune({
      amount: cbs.requireDecimal('vCBS'),
      deferral: cbs.decimal('vDifCBS'),
      presumedCredit: readPresumedCredit(cbs.child('gCBSCredPres'), 'pCredPresCBS', 'vCredPresCBS'),
    }),
    regularTaxation: regular && {
      ibsStateRate: regular.requireDecimal('pAliqEfeRegIBSUF'),
      ibsStateAmount: regular.requireDecimal('vTribRegIBSUF'),
      ibsMunicipalRate: regular.requireDecimal('pAliqEfeRegIBSMun'),
      ibsMunicipalAmount: regular.requireDecimal('vTribRegIBSMun'),
      cbsRate: regular.requireDecimal('pAliqEfeRegCBS'),
      cbsAmount: regular.requireDecimal('vTribRegCBS'),
    },
    governmentPurchase: government && {
      ibsStateRate: government.requireDecimal('pIBSUF'),
      ibsStateAmount: government.requireDecimal('vIBSUF'),
      ibsMunicipalRate: government.requireDecimal('pIBSMun'),
      ibsMunicipalAmount: government.requireDecimal('vIBSMun'),
      cbsRate: government.requireDecimal('pCBS'),
      cbsAmount: government.requireDecimal('vCBS'),
    },
  });
}

function readRate(group: XmlElement, rateTag: string, reductionTag: string, effectiveTag: string): NfseRate {
  return prune({
    rate: group.requireDecimal(rateTag),
    reductionRate: group.decimal(reductionTag),
    effectiveRate: group.requireDecimal(effectiveTag),
  });
}

function readTotalShare(group: XmlElement, amountTag: string, deferralTag: string): { amount: string; deferral?: string } {
  return prune({ amount: group.requireDecimal(amountTag), deferral: group.decimal(deferralTag) });
}

function readPresumedCredit(
  group: XmlElement | undefined,
  rateTag: string,
  amountTag: string,
): { rate: string; amount: string } | undefined {
  return group && { rate: group.requireDecimal(rateTag), amount: group.requireDecimal(amountTag) };
}
