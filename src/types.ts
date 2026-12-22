/**
 * The typed result of {@link parseNfe}. Every field documents the XML tag it comes from, using the
 * IDs of the official layout (MOC 7.0 Anexo I and NT 2025.002-RTC) where they help.
 *
 * Optional fields are `undefined` when the tag is absent. Text is returned as written in the XML
 * (entities decoded, surrounding whitespace trimmed).
 */

/**
 * A decimal number exactly as written in the XML, e.g. `"1234.50"` or `"0.9000"`.
 *
 * Monetary values, rates and quantities are never converted to `number`, so no precision is lost.
 * The parser guarantees the format `digits[.digits]` (no sign, no exponent).
 */
export type Decimal = string;

/** `<CRT>` (C21): 1=Simples Nacional; 2=Simples Nacional, excess of the gross revenue sublimit; 3=Regime Normal; 4=Simples Nacional, MEI. */
export type TaxRegimeCode = '1' | '2' | '3' | '4';

/**
 * `<tpRegimeIBSCBS>` (C21a, created by NT 2026.005).
 *
 * - `1`: Simples Nacional (CRT 1 or 2) that **opted for the regular IBS/CBS regime**.
 * - `2`: Regime Normal (CRT 3) with a pending Simples Nacional option (CRT 1), without the regular IBS/CBS regime.
 * - `3`: Regime Normal (CRT 3) with a pending Simples Nacional option (CRT 2), without the regular IBS/CBS regime.
 * - `4`: Regime Normal (CRT 3) with a pending Simples Nacional option (CRT 1 or 2), with the regular IBS/CBS regime.
 *
 * Absent in every other situation.
 */
export type IbsCbsRegimeType = '1' | '2' | '3' | '4';

/** A Brazilian taxpayer ID: `<CNPJ>` (14 characters, may be alphanumeric since NT 2026.004) or `<CPF>` (11 digits). */
export type BrazilianTaxId = { type: 'CNPJ'; value: string } | { type: 'CPF'; value: string };

/** The recipient ID: `<CNPJ>`, `<CPF>` or `<idEstrangeiro>` (foreign buyer; may be an empty string). */
export type RecipientTaxId = BrazilianTaxId | { type: 'FOREIGN'; value: string };

/** An NF-e (modelo 55) read from `<nfeProc>` or `<NFe>`. */
export interface Nfe {
  /** Access key (chave de acesso): `<infNFe Id>` without the `NFe` prefix. 44 characters, digits and uppercase letters. */
  accessKey: string;
  /** Layout version, `<infNFe versao>` (e.g. `"4.00"`). */
  layoutVersion: string;
  /** Document model, `<ide><mod>`. Only `55` (NF-e) is supported. */
  model: '55';
  /** `<ide><serie>`, as written (e.g. `"1"`). */
  series: string;
  /** `<ide><nNF>`, as written (e.g. `"123"`). */
  number: string;
  /** `<ide><dhEmi>`: ISO 8601 date-time with UTC offset, as written (e.g. `"2026-12-15T10:30:00-03:00"`). */
  issuedAt: string;
  /** `<ide><natOp>`: description of the operation. */
  operationNature: string;
  /** `<ide><tpNF>`: `0` = incoming (entrada), `1` = outgoing (saída). */
  operationType: '0' | '1';
  /** `<ide><finNFe>`: purpose (1=normal, 2=complementary, 3=adjustment, 4=return, plus the credit/debit notes of the tax reform). */
  purpose: string;
  /** `<ide><tpAmb>`: `1` = production, `2` = homologation (test, no fiscal value). */
  environment: '1' | '2';
  /** `<ide><gCompraGov>` (BB01, NT 2025.002-RTC): the NF-e is a purchase by a government entity. */
  governmentPurchase?: GovernmentPurchase;
  issuer: Issuer;
  /** `<dest>`. Absent when the NF-e has no recipient group. */
  recipient?: Recipient;
  /** `<det>` elements, in document order. */
  items: Item[];
  totals: Totals;
  /** `<protNFe><infProt>`: present only when the root is `<nfeProc>`. */
  protocol?: AuthorizationProtocol;
}

/** `<gCompraGov>` (BB01). Codes are kept as written; the NT lists their meanings. */
export interface GovernmentPurchase {
  /** `<tpEnteGov>` (BB02): 1=União, 2=Estado, 3=Distrito Federal, 4=Município, 5=Consórcio Público, 6=Comitê Gestor do IBS. */
  entityType: string;
  /** `<pRedutor>` (BB03): rate reduction for government purchases, in percent. */
  rateReduction: Decimal;
  /** `<tpOperGov>` (BB04): 1 to 4, how supply and payment relate in time. */
  operationType: string;
  /** `<refDFeAnt>` (BB05, up to 99): access keys of the earlier documents of the same purchase. */
  previousDocumentKeys: string[];
}

/** `<enderEmit>` / `<enderDest>`, reduced to the location fields. */
export interface Address {
  /** `<cMun>`: IBGE city code. */
  cityCode: string;
  /** `<xMun>`. */
  cityName: string;
  /** `<UF>`: state abbreviation (`EX` for abroad). */
  state: string;
}

/** `<emit>`. */
export interface Issuer {
  /** `<CNPJ>` or `<CPF>`. */
  taxId: BrazilianTaxId;
  /** `<xNome>`: legal name (razão social). */
  name: string;
  /** `<xFant>`. */
  tradeName?: string;
  /** `<IE>`: state registration. */
  stateRegistration?: string;
  /** `<enderEmit>`. */
  address: Address;
  /** `<CRT>` (C21): tax regime code. See {@link TaxRegimeCode}. */
  taxRegimeCode: TaxRegimeCode;
  /** `<tpRegimeIBSCBS>` (C21a, NT 2026.005). See {@link IbsCbsRegimeType}. */
  ibsCbsRegimeType?: IbsCbsRegimeType;
}

/** `<dest>`. */
export interface Recipient {
  /** `<CNPJ>`, `<CPF>` or `<idEstrangeiro>`. */
  taxId?: RecipientTaxId;
  /** `<xNome>`. */
  name?: string;
  /** `<IE>`: state registration (may be `ISENTO`). */
  stateRegistration?: string;
  /** `<enderDest>`. */
  address?: Address;
}

/** `<det>`: one line of the NF-e. */
export interface Item {
  /** `<det nItem>`: 1 to 990. */
  itemNumber: number;
  /** `<prod><cProd>`: the issuer's product code. */
  productCode: string;
  /** `<prod><xProd>`. */
  description: string;
  /** `<prod><NCM>`. */
  ncm: string;
  /** `<prod><CFOP>`. */
  cfop: string;
  /** `<prod><uCom>`: commercial unit. */
  unit: string;
  /** `<prod><qCom>`: commercial quantity. */
  quantity: Decimal;
  /** `<prod><vUnCom>`: commercial unit price. */
  unitPrice: Decimal;
  /** `<prod><vProd>`: gross total of the line. */
  totalPrice: Decimal;
  /** `<prod><vFrete>`. */
  freight?: Decimal;
  /** `<prod><vSeg>`. */
  insurance?: Decimal;
  /** `<prod><vDesc>`. */
  discount?: Decimal;
  /** `<prod><vOutro>`: other charges. */
  otherCharges?: Decimal;
  /** `<prod><cAtivSN>` (I17d, NT 2026.005): Simples Nacional activity code. */
  simplesNacionalActivityCode?: string;
  /** `<imposto>`. */
  taxes: ItemTaxes;
}

/** `<det><imposto>`. Each tax is absent when its group is absent. */
export interface ItemTaxes {
  /** `<ICMS>`. */
  icms?: Icms;
  /** `<IPI>`. */
  ipi?: Ipi;
  /** `<PIS>`. */
  pis?: PisCofins;
  /** `<COFINS>`. */
  cofins?: PisCofins;
  /** `<IS>` (UB01): Imposto Seletivo (selective tax). */
  selectiveTax?: SelectiveTax;
  /** `<IBSCBS>` (UB12, NT 2025.002-RTC). */
  ibsCbs?: IbsCbs;
}

/**
 * `<IS>` (UB01): Imposto Seletivo, the excise tax on goods harmful to health or the environment.
 * Follows NT 2026.013-RTC v1.00, which moved the calculation into `<gIS>`; documents in the earlier
 * NT 2025.002 layout (fields directly under `<IS>`) are read the same way.
 */
export interface SelectiveTax {
  /** `<CSTIS>` (UB02): tax situation code, 3 digits. */
  cst: string;
  /** `<cClassTribIS>` (UB03): tax classification code, 6 digits. */
  classificationCode: string;
  /** `<gIS>` (UB04): the calculation. Absent when the classification needs none. */
  calculation?: SelectiveTaxCalculation;
}

/** `<gIS>` (UB04). */
export interface SelectiveTaxCalculation {
  /** `<vBCIS>` (UB05): tax base. */
  baseAmount: Decimal;
  /** `<pIS>` (UB06): ad valorem rate, in percent. */
  rate: Decimal;
  /** `<adRemIS>` (UB07): specific rate per unit (cigarettes). */
  specificRate?: Decimal;
  /** `<uTrib>` (UB09): taxable unit for the specific rate. */
  unit?: string;
  /** `<qTrib>` (UB10): taxable quantity for the specific rate. */
  quantity?: Decimal;
  /** `<vIS>` (UB11): selective tax amount. */
  amount: Decimal;
  /** `<gInfAlcool>` (UB05a, NT 2026.013): alcoholic beverages. */
  alcohol?: {
    /** `<pAlcool>` (UB05b): alcohol content, in percent (e.g. `"13.0"`). */
    content: Decimal;
    /** `<vTotalAlcoolFornecido>` (UB05c): litres of alcohol supplied in the previous calendar year (small producers). */
    previousYearVolume?: Decimal;
  };
  /** `<gRed>` (UB10a, NT 2026.013): reduction of the ad valorem rate. */
  rateReduction?: {
    /** `<pRedAliqIS>`: reduction, in percent. */
    reductionRate: Decimal;
    /** `<pAliqEfetIS>`: effective rate applied to the base, in percent. */
    effectiveRate: Decimal;
  };
  /** `<gTribRegular>` (UB11a, NT 2026.013): what the regular taxation would be. */
  regularTaxation?: {
    /** `<CSTRegIS>`. */
    cst: string;
    /** `<cClassTribRegIS>`. */
    classificationCode: string;
    /** `<pAliqEfetRegIS>`. */
    effectiveRate: Decimal;
    /** `<adRemRegIS>`. */
    specificRate?: Decimal;
    /** `<vTribRegIS>`. */
    amount: Decimal;
  };
}

/** `<ICMS>`: the single taxation group inside it (`ICMS00`, `ICMS40`, `ICMSSN102`...). */
export interface Icms {
  /** Name of the group, e.g. `"ICMS00"` or `"ICMSSN101"`. */
  group: string;
  /** `<orig>`: origin of the goods. */
  origin?: string;
  /** `<CST>` (Regime Normal groups). */
  cst?: string;
  /** `<CSOSN>` (Simples Nacional groups). */
  csosn?: string;
  /** `<vBC>`. */
  baseAmount?: Decimal;
  /** `<pICMS>`. */
  rate?: Decimal;
  /** `<vICMS>`. */
  amount?: Decimal;
  /** `<vBCST>`. */
  stBaseAmount?: Decimal;
  /** `<vICMSST>`. */
  stAmount?: Decimal;
  /** `<pCredSN>`: ICMS credit rate a Simples Nacional issuer passes on (art. 23 LC 123/2006). */
  simplesNacionalCreditRate?: Decimal;
  /** `<vCredICMSSN>`: ICMS credit amount a Simples Nacional issuer passes on. */
  simplesNacionalCreditAmount?: Decimal;
}

/** `<IPI>`: the taxation group inside it (`IPITrib` or `IPINT`). */
export interface Ipi {
  /** `"IPITrib"` or `"IPINT"`. */
  group: string;
  /** `<CST>`. */
  cst?: string;
  /** `<vBC>`. */
  baseAmount?: Decimal;
  /** `<pIPI>`. */
  rate?: Decimal;
  /** `<vIPI>`. */
  amount?: Decimal;
}

/** `<PIS>` / `<COFINS>`: the taxation group inside it (`PISAliq`, `PISNT`, `COFINSOutr`...). */
export interface PisCofins {
  /** Name of the group, e.g. `"PISAliq"`. */
  group: string;
  /** `<CST>`. */
  cst?: string;
  /** `<vBC>`. */
  baseAmount?: Decimal;
  /** `<pPIS>` / `<pCOFINS>`. */
  rate?: Decimal;
  /** `<vPIS>` / `<vCOFINS>`. */
  amount?: Decimal;
}

/** `<IBSCBS>` (UB12): IBS and CBS of the item, from the tax reform (NT 2025.002-RTC). */
export interface IbsCbs {
  /** `<CST>` (UB13): IBS/CBS tax situation code, 3 digits. */
  cst: string;
  /** `<cClassTrib>` (UB14): IBS/CBS tax classification code, 6 digits. */
  classificationCode: string;
  /** `<indDoacao>` (UB14a): `1` for donations and free samples. */
  donationIndicator?: string;
  /**
   * The calculation group chosen by the CST (choice UB14k). Absent when the CST needs none.
   * Discriminated by `kind`.
   */
  calculation?: IbsCbsCalculation;
  /** `<gTribSN>` (UB115a, NT 2026.005): IBS/CBS of a Simples Nacional issuer without the regular regime. */
  simplesNacional?: IbsCbsSimplesNacional;
  /** `<gEstornoCred>` (UB116): credit reversal (estorno), e.g. for goods lost, stolen or perished. */
  creditReversal?: IbsCbsCreditReversal;
  /** The presumed credit group (choice UB119): `<gCredPresOper>` or `<gCredPresIBSZFM>`. Discriminated by `kind`. */
  presumedCredit?: IbsCbsPresumedCredit;
}

/** `<gEstornoCred>` (UB116). */
export interface IbsCbsCreditReversal {
  /** `<vIBSEstCred>` (UB117). */
  ibsAmount: Decimal;
  /** `<vCBSEstCred>` (UB118). */
  cbsAmount: Decimal;
  /** `<dPerda>` (UB118a): date of the loss, `AAAA-MM-DD`. */
  lossDate?: string;
}

/** The UB119 choice. */
export type IbsCbsPresumedCredit = IbsCbsOperationPresumedCredit | IbsCbsFreeTradeZonePresumedCredit;

/** `<gCredPresOper>` (UB120): presumed credit of the operation. */
export interface IbsCbsOperationPresumedCredit {
  kind: 'operation';
  /** `<vBCCredPres>` (UB121): base of the presumed credit. */
  baseAmount: Decimal;
  /** `<cCredPres>` (UB122): presumed credit classification code (table cCredPres). */
  code: string;
  /** `<xDecPag>` (UB122a): statement of payment to the supplier. */
  paymentStatement?: string;
  /** `<gIBSCredPres>` (UB123). */
  ibs?: PresumedCreditShare;
  /** `<gCBSCredPres>` (UB127). */
  cbs?: PresumedCreditShare;
}

/** `<gIBSCredPres>` / `<gCBSCredPres>`: exactly one of `amount` and `suspendedAmount` is present. */
export interface PresumedCreditShare {
  /** `<pCredPres>`: rate, in percent. */
  rate: Decimal;
  /** `<vCredPres>`: presumed credit. */
  amount?: Decimal;
  /** `<vCredPresCondSus>`: presumed credit under a suspensive condition. */
  suspendedAmount?: Decimal;
}

/** `<gCredPresIBSZFM>` (UB131): IBS presumed credit in the Zona Franca de Manaus. */
export interface IbsCbsFreeTradeZonePresumedCredit {
  kind: 'freeTradeZone';
  /** `<competApur>` (UB132): reference period (year and month, 7 characters), as written. */
  period: string;
  /** `<tpCredPresIBSZFM>` (UB133): 0 to 4, the class of goods (art. 450 § 1º LC 214/2025). */
  classification: string;
  /** `<vCredPresIBSZFM>` (UB134). */
  amount: Decimal;
}

/** The UB14k choice: exactly one of these groups. */
export type IbsCbsCalculation =
  | IbsCbsStandard
  | IbsCbsMonophasic
  | IbsCbsCreditTransfer
  | IbsCbsCompetenceAdjustment;

/** `<gIBSCBS>` (UB15): the standard IBS/CBS calculation. */
export interface IbsCbsStandard {
  kind: 'standard';
  /** `<vBC>` (UB16): IBS/CBS tax base. */
  baseAmount: Decimal;
  /** `<gRedBC>` (UB16a): reduction of the tax base. */
  baseReduction?: {
    /** `<vRedBCIBS>` (UB16b). */
    ibs?: Decimal;
    /** `<vRedBCCBS>` (UB16c). */
    cbs?: Decimal;
  };
  /** `<gIBSUF>` (UB17): state share of the IBS (`pIBSUF` / `vIBSUF`). */
  ibsState: IbsCbsShare;
  /** `<gIBSMun>` (UB36): municipal share of the IBS (`pIBSMun` / `vIBSMun`). */
  ibsMunicipal: IbsCbsShare;
  /** `<vIBS>` (UB54a): total IBS of the item (state + municipal). */
  ibsAmount?: Decimal;
  /** `<gCBS>` (UB55): CBS (`pCBS` / `vCBS`). */
  cbs: IbsCbsShare;
  /** `<gTribRegular>` (UB68): what the regular taxation would be. */
  regularTaxation?: IbsCbsRegularTaxation;
  /** `<gTribCompraGov>` (UB82a): composition of the IBS/CBS amounts in a government purchase. */
  governmentPurchase?: IbsCbsGovernmentPurchase;
}

/** `<gTribCompraGov>` (UB82a). */
export interface IbsCbsGovernmentPurchase {
  /** `<pAliqIBSUF>`. */
  ibsStateRate: Decimal;
  /** `<vTribIBSUF>`. */
  ibsStateAmount: Decimal;
  /** `<pAliqIBSMun>`. */
  ibsMunicipalRate: Decimal;
  /** `<vTribIBSMun>`. */
  ibsMunicipalAmount: Decimal;
  /** `<pAliqCBS>`. */
  cbsRate: Decimal;
  /** `<vTribCBS>`. */
  cbsAmount: Decimal;
}

/** `<gIBSUF>`, `<gIBSMun>` or `<gCBS>`. */
export interface IbsCbsShare {
  /** `<pIBSUF>` / `<pIBSMun>` / `<pCBS>`: rate, in percent. */
  rate: Decimal;
  /** `<vIBSUF>` / `<vIBSMun>` / `<vCBS>`: amount. */
  amount: Decimal;
  /** `<gDif>`: deferral. */
  deferral?: {
    /** `<pDif>`. */
    rate: Decimal;
    /** `<vDif>`. */
    amount: Decimal;
  };
  /** `<gDevTrib>`: tax refund (cashback). */
  refund?: {
    /** `<pDevTrib>`. */
    rate?: Decimal;
    /** `<vDevTrib>`. */
    amount: Decimal;
  };
  /** `<gRed>`: rate reduction. */
  rateReduction?: {
    /** `<pRedAliq>`: reduction, in percent. */
    reductionRate: Decimal;
    /** `<pAliqEfet>`: effective rate applied to the base, in percent. */
    effectiveRate: Decimal;
  };
}

/** `<gTribRegular>` (UB68). */
export interface IbsCbsRegularTaxation {
  /** `<CSTReg>`. */
  cst: string;
  /** `<cClassTribReg>`. */
  classificationCode: string;
  /** `<pAliqEfetRegIBSUF>`. */
  ibsStateRate: Decimal;
  /** `<vTribRegIBSUF>`. */
  ibsStateAmount: Decimal;
  /** `<pAliqEfetRegIBSMun>`. */
  ibsMunicipalRate: Decimal;
  /** `<vTribRegIBSMun>`. */
  ibsMunicipalAmount: Decimal;
  /** `<pAliqEfetRegCBS>`. */
  cbsRate: Decimal;
  /** `<vTribRegCBS>`. */
  cbsAmount: Decimal;
}

/** `<gIBSCBSMono>` (UB84): monophasic fuel taxation. Only the item totals are read. */
export interface IbsCbsMonophasic {
  kind: 'monophasic';
  /** `<vTotIBSMonoItem>` (UB105a). */
  ibsAmount?: Decimal;
  /** `<vTotCBSMonoItem>` (UB105b). */
  cbsAmount?: Decimal;
}

/** `<gTransfCred>` (UB106): transfer of credits. */
export interface IbsCbsCreditTransfer {
  kind: 'creditTransfer';
  /** `<competApur>` (UB106a): reference period (year and month, 7 characters), as written. */
  period?: string;
  /** `<vIBS>` (UB107). */
  ibsAmount: Decimal;
  /** `<vCBS>` (UB108). */
  cbsAmount: Decimal;
}

/** `<gAjusteCompet>` (UB112): adjustment of the reference period. */
export interface IbsCbsCompetenceAdjustment {
  kind: 'competenceAdjustment';
  /** `<competApur>` (UB113): reference period (year and month, 7 characters), as written. */
  period: string;
  /** `<vIBS>` (UB114). */
  ibsAmount: Decimal;
  /** `<vCBS>` (UB115). */
  cbsAmount: Decimal;
}

/** `<gTribSN>` (UB115a, NT 2026.005). */
export interface IbsCbsSimplesNacional {
  /** `<gIBSSN>`: `pIBSSN` / `vIBSSN`. */
  ibs?: { rate: Decimal; amount: Decimal };
  /** `<gCBSSN>`: `pCBSSN` / `vCBSSN`. */
  cbs: { rate: Decimal; amount: Decimal };
}

/** `<total>`. */
export interface Totals {
  /** `<ICMSTot>`. */
  icms: IcmsTotals;
  /** `<ISTot><vIS>` (W31, W33): total Imposto Seletivo. */
  selectiveTax?: Decimal;
  /** `<IBSCBSTot>` (W34). */
  ibsCbs?: IbsCbsTotals;
  /** `<vNFTot>` (W60): NF-e total including IBS, CBS and IS. */
  totalWithIbsCbsIs?: Decimal;
}

/** `<ICMSTot>`. Despite the name, it also carries the products total and the NF-e total. */
export interface IcmsTotals {
  /** `<vBC>`. */
  icmsBase?: Decimal;
  /** `<vICMS>`. */
  icms?: Decimal;
  /** `<vICMSDeson>`. */
  icmsRelief?: Decimal;
  /** `<vFCP>`. */
  fcp?: Decimal;
  /** `<vBCST>`. */
  icmsStBase?: Decimal;
  /** `<vST>`. */
  icmsSt?: Decimal;
  /** `<vFCPST>`. */
  fcpSt?: Decimal;
  /** `<vFCPSTRet>`. */
  fcpStWithheld?: Decimal;
  /** `<vProd>`. */
  products: Decimal;
  /** `<vFrete>`. */
  freight?: Decimal;
  /** `<vSeg>`. */
  insurance?: Decimal;
  /** `<vDesc>`. */
  discount?: Decimal;
  /** `<vII>`. */
  importTax?: Decimal;
  /** `<vIPI>`. */
  ipi?: Decimal;
  /** `<vIPIDevol>`. */
  ipiReturned?: Decimal;
  /** `<vPIS>`. */
  pis?: Decimal;
  /** `<vCOFINS>`. */
  cofins?: Decimal;
  /** `<vOutro>`. */
  otherCharges?: Decimal;
  /** `<vNF>` (W16): NF-e total. */
  invoiceTotal: Decimal;
  /** `<vTotTrib>`: approximate total of taxes (Lei 12.741/2012). */
  approximateTaxes?: Decimal;
}

/** `<IBSCBSTot>` (W34). */
export interface IbsCbsTotals {
  /** `<vBCIBSCBS>` (W35). */
  baseAmount?: Decimal;
  /** `<gIBS>` (W36). */
  ibs?: {
    /** `<gIBSUF>` (W37). */
    state: IbsCbsTotalShare;
    /** `<gIBSMun>` (W42). */
    municipal: IbsCbsTotalShare;
    /** `<vIBS>` (W47). */
    amount: Decimal;
    /** `<vCredPres>` (W48): presumed credit. */
    presumedCredit?: Decimal;
    /** `<vCredPresCondSus>` (W49): presumed credit under a suspensive condition. */
    presumedCreditSuspended?: Decimal;
  };
  /** `<gCBS>` (W50). */
  cbs?: IbsCbsTotalShare & {
    /** `<vCredPres>` (W56a). */
    presumedCredit?: Decimal;
    /** `<vCredPresCondSus>` (W56b). */
    presumedCreditSuspended?: Decimal;
  };
  /** `<gMono>` (W57): monophasic totals. */
  monophasic?: {
    /** `<vIBSMono>`. */
    ibs?: Decimal;
    /** `<vCBSMono>`. */
    cbs?: Decimal;
    /** `<vIBSMonoReten>`. */
    ibsWithheld?: Decimal;
    /** `<vCBSMonoReten>`. */
    cbsWithheld?: Decimal;
    /** `<vIBSMonoRet>`. */
    ibsPreviouslyWithheld?: Decimal;
    /** `<vCBSMonoRet>`. */
    cbsPreviouslyWithheld?: Decimal;
  };
  /** `<gEstornoCred>` (W59e): credit reversal. */
  creditReversal?: {
    /** `<vIBSEstCred>`. */
    ibs: Decimal;
    /** `<vCBSEstCred>`. */
    cbs: Decimal;
  };
  /** `<gTribSN>` (W59h, NT 2026.005): totals of a Simples Nacional issuer without the regular regime. */
  simplesNacional?: {
    /** `<vIBSSN>`. */
    ibs: Decimal;
    /** `<vCBSSN>`. */
    cbs: Decimal;
  };
}

/** `<gIBSUF>`, `<gIBSMun>` (inside `<gIBS>`) or `<gCBS>` of `<IBSCBSTot>`. */
export interface IbsCbsTotalShare {
  /** `<vDif>`: deferred amount. */
  deferral?: Decimal;
  /** `<vDevTrib>`: refunded amount. */
  refund?: Decimal;
  /** `<vIBSUF>` / `<vIBSMun>` / `<vCBS>`. */
  amount: Decimal;
}

/** `<protNFe><infProt>`: the SEFAZ response attached to the NF-e. */
export interface AuthorizationProtocol {
  /** `<chNFe>`. Always equal to {@link Nfe.accessKey} (checked by the parser). */
  accessKey: string;
  /** `<dhRecbto>`: when SEFAZ processed the NF-e. */
  receivedAt: string;
  /** `<nProt>`: protocol number. */
  protocolNumber?: string;
  /** `<cStat>`: status code. `100` and `150` mean authorized; anything else does not. */
  statusCode: string;
  /** `<xMotivo>`: status message. */
  statusMessage: string;
}
