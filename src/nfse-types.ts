/**
 * The typed result of {@link parseNfse}: an NFS-e of the national standard (NFS-e Nacional, root
 * `<NFSe>`, namespace `http://www.sped.fazenda.gov.br/nfse`). Tags follow Anexo I and the XSD of
 * leiaute 1.02 (gov.br/nfse); paths below are relative to `<infNFSe>` or to `<DPS><infDPS>`.
 */
import type { BrazilianTaxId, Decimal } from './types.js';

/** `<opSimpNac>`: 1 = not opted in; 2 = MEI; 3 = ME/EPP; 4 = pending option (announced by NT SE/CGNFS-e 009, not in XSD 1.02). */
export type SimplesNacionalStatus = '1' | '2' | '3' | '4';

/**
 * `<regApIBSCBSSN>`, announced by NT SE/CGNFS-e 009 v1.02 and **not in XSD 1.02 yet**: how a Simples
 * Nacional provider pays IBS/CBS. 1 = both through the Simples; 2 = CBS through the Simples and IBS in
 * the regular regime; 3 = both in the regular regime. Until it is in production it is always absent.
 */
export type IbsCbsSimplesAssessment = '1' | '2' | '3';

/** `<CNPJ>`, `<CPF>` or `<NIF>` (foreign tax ID). */
export type NfsePartyTaxId = BrazilianTaxId | { type: 'FOREIGN'; value: string };

/** An NFS-e Nacional. */
export interface Nfse {
  /** Access key: `<infNFSe Id>` without the `NFS` prefix. 50 characters. */
  accessKey: string;
  /** `<NFSe versao>` (e.g. `"1.02"`). */
  layoutVersion: string;
  /** `<infNFSe><nNFSe>`. */
  number: string;
  /** `<infNFSe><cStat>`: 100 = generated; other codes for court/administrative decisions. */
  statusCode: string;
  /** `<infNFSe><dhProc>`: when the NFS-e was generated, as written. */
  processedAt: string;
  /** `<infDPS><dhEmi>`: when the DPS was issued, as written. */
  issuedAt: string;
  /** `<infDPS><dCompet>`: competence date `AAAA-MM-DD`. */
  competenceDate: string;
  /** `<infDPS><tpAmb>`: `1` = production, `2` = homologation. */
  environment: '1' | '2';
  /** `<infDPS><tpEmit>`: who issued it: `1` = provider, `2` = taker, `3` = intermediary. */
  issuerRole: '1' | '2' | '3';
  /** `<infDPS><finNFSe>`: 0 = regular, 1 = credit note, 2 = debit note. */
  purpose?: string;
  /** `<infNFSe><emit>`. */
  issuer: NfseIssuer;
  /** `<infDPS><prest>`: the service provider (the supplier, for whoever bought the service). */
  provider: NfseProvider;
  /** `<infDPS><toma>`. */
  taker?: NfseTaker;
  /** `<infDPS><serv><cServ>`. */
  service: NfseService;
  amounts: NfseAmounts;
  /** IBS/CBS: declared in the DPS and calculated by the national system. */
  ibsCbs?: NfseIbsCbs;
}

/** `<emit>`. */
export interface NfseIssuer {
  /** `<CNPJ>` or `<CPF>`. */
  taxId: BrazilianTaxId;
  /** `<xNome>`. */
  name: string;
  /** `<xFant>`. */
  tradeName?: string;
  /** `<IM>`: municipal registration. */
  municipalRegistration?: string;
  /** `<enderNac>`: `<cMun>` and `<UF>`. */
  address: { cityCode: string; state: string };
}

/** `<prest>`. */
export interface NfseProvider {
  /** `<CNPJ>`, `<CPF>` or `<NIF>`. Absent when only `<cNaoNIF>` is given. */
  taxId?: NfsePartyTaxId;
  /** `<prest><xNome>`, or `<emit><xNome>` when the provider issued the note (`tpEmit` = 1), where the layout puts it. */
  name?: string;
  /** `<IM>`. */
  municipalRegistration?: string;
  /** `<regTrib><opSimpNac>`. See {@link SimplesNacionalStatus}. */
  simplesNacionalStatus: SimplesNacionalStatus;
  /** `<regTrib><regApTribSN>`: 1 to 3, how federal taxes and ISSQN are assessed after a sublimit is exceeded. */
  simplesNacionalAssessment?: '1' | '2' | '3';
  /** `<regTrib><regApIBSCBSSN>` (NT 009, not in XSD 1.02 yet). See {@link IbsCbsSimplesAssessment}. */
  ibsCbsSimplesAssessment?: IbsCbsSimplesAssessment;
  /** `<regTrib><regEspTrib>`: municipal special regime (0 = none). */
  specialRegime: string;
}

/** `<toma>`. */
export interface NfseTaker {
  /** `<CNPJ>`, `<CPF>` or `<NIF>`. */
  taxId?: NfsePartyTaxId;
  /** `<xNome>`. */
  name?: string;
}

/** `<serv><cServ>`. */
export interface NfseService {
  /** `<cTribNac>`: national service code (LC 116/2003 list), 6 digits. */
  nationalCode: string;
  /** `<cTribMun>`: municipal code, 3 digits. */
  municipalCode?: string;
  /** `<cNBS>`: NBS code, 9 digits. */
  nbsCode?: string;
  /** `<xDescServ>`. */
  description: string;
}

/** Service amounts and ISSQN. */
export interface NfseAmounts {
  /** `<infDPS><valores><vServPrest><vServ>`: service amount. */
  service: Decimal;
  /** `<vDescCondIncond><vDescIncond>`. */
  unconditionalDiscount?: Decimal;
  /** `<vDescCondIncond><vDescCond>`. */
  conditionalDiscount?: Decimal;
  /** `<infNFSe><valores><vBC>`: ISSQN base. */
  issqnBase?: Decimal;
  /** `<infNFSe><valores><pAliqAplic>`: ISSQN rate, in percent. */
  issqnRate?: Decimal;
  /** `<infNFSe><valores><vISSQN>`. */
  issqn?: Decimal;
  /** `<infNFSe><valores><vTotalRet>`: total withheld taxes. */
  totalWithheld?: Decimal;
  /** `<infNFSe><valores><vLiq>`: net amount. */
  net: Decimal;
}

/** IBS/CBS of the NFS-e. */
export interface NfseIbsCbs {
  /** `<infDPS><IBSCBS>`: what the issuer declared. */
  declared?: NfseIbsCbsDeclared;
  /** `<infNFSe><IBSCBS>`: what the national system calculated. */
  calculated?: NfseIbsCbsCalculated;
}

/** `<infDPS><IBSCBS>`. */
export interface NfseIbsCbsDeclared {
  /** `<valores><trib><CST>`, 3 digits. */
  cst: string;
  /** `<valores><trib><cClassTrib>`, 6 digits. */
  classificationCode: string;
  /** `<indFinal>`: 1 = personal use or consumption. */
  finalConsumer?: string;
  /** `<cIndOp>`: operation indicator (table "código indicador de operação"). */
  operationIndicator?: string;
  /** `<gIBSCBS><cCredPres>`: presumed credit code. */
  presumedCreditCode?: string;
  /** `<gIBSCBS><gTribRegular>`: `CSTReg` and `cClassTribReg`. */
  regularTaxation?: { cst: string; classificationCode: string };
  /** `<gIBSCBS><gDif>`: deferral rates, in percent. */
  deferral?: { ibsStateRate: Decimal; ibsMunicipalRate: Decimal; cbsRate: Decimal };
}

/** `<infNFSe><IBSCBS>`. */
export interface NfseIbsCbsCalculated {
  /** `<cLocalidadeIncid>`: IBGE code of the place of supply. */
  localityCode?: string;
  /** `<pRedutor>`: rate reduction in government purchases, in percent. */
  governmentReduction?: Decimal;
  /** `<valores>`: base and rates. */
  rates?: {
    /** `<vBC>`. */
    baseAmount?: Decimal;
    /** `<uf>`: `pIBSUF`, `pRedAliqUF`, `pAliqEfetUF`. */
    ibsState: NfseRate;
    /** `<mun>`: `pIBSMun`, `pRedAliqMun`, `pAliqEfetMun`. */
    ibsMunicipal: NfseRate;
    /** `<fed>`: `pCBS`, `pRedAliqCBS`, `pAliqEfetCBS`. */
    cbs: NfseRate;
  };
  /** `<totCIBS><vTotNF>`: note total including IBS and CBS. */
  invoiceTotal: Decimal;
  /** `<totCIBS><gIBS>`. */
  ibs?: {
    /** `<vIBSTot>`. */
    amount: Decimal;
    /** `<gIBSUFTot>`: `vIBSUF`, `vDifUF`. */
    state: { amount: Decimal; deferral?: Decimal };
    /** `<gIBSMunTot>`: `vIBSMun`, `vDifMun`. */
    municipal: { amount: Decimal; deferral?: Decimal };
    /** `<gIBSCredPres>`: `pCredPresIBS`, `vCredPresIBS`. */
    presumedCredit?: { rate: Decimal; amount: Decimal };
  };
  /** `<totCIBS><gCBS>`. */
  cbs?: {
    /** `<vCBS>`. */
    amount: Decimal;
    /** `<vDifCBS>`. */
    deferral?: Decimal;
    /** `<gCBSCredPres>`: `pCredPresCBS`, `vCredPresCBS`. */
    presumedCredit?: { rate: Decimal; amount: Decimal };
  };
  /** `<totCIBS><gTribRegular>`. */
  regularTaxation?: {
    /** `<pAliqEfeRegIBSUF>`. */
    ibsStateRate: Decimal;
    /** `<vTribRegIBSUF>`. */
    ibsStateAmount: Decimal;
    /** `<pAliqEfeRegIBSMun>`. */
    ibsMunicipalRate: Decimal;
    /** `<vTribRegIBSMun>`. */
    ibsMunicipalAmount: Decimal;
    /** `<pAliqEfeRegCBS>`. */
    cbsRate: Decimal;
    /** `<vTribRegCBS>`. */
    cbsAmount: Decimal;
  };
  /** `<totCIBS><gTribCompraGov>`: `pIBSUF`, `vIBSUF`, `pIBSMun`, `vIBSMun`, `pCBS`, `vCBS`. */
  governmentPurchase?: {
    ibsStateRate: Decimal;
    ibsStateAmount: Decimal;
    ibsMunicipalRate: Decimal;
    ibsMunicipalAmount: Decimal;
    cbsRate: Decimal;
    cbsAmount: Decimal;
  };
}

/** A nominal rate, its reduction and the effective rate, in percent. */
export interface NfseRate {
  rate: Decimal;
  reductionRate?: Decimal;
  effectiveRate: Decimal;
}
