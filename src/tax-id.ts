import type { XmlElement } from './element.js';
import type { BrazilianTaxId } from './types.js';

/** Digits and uppercase letters: CNPJ and access keys became alphanumeric in NT 2026.004. */
const CNPJ = /^[0-9A-Z]{14}$/;
const CPF = /^\d{11}$/;

/** `<CNPJ>` or `<CPF>` of a party, never both. */
export function findBrazilianTaxId(element: XmlElement): BrazilianTaxId | undefined {
  if (element.has('CNPJ') && element.has('CPF')) {
    throw element.invalid('CPF', `<${element.path.split('/').pop() ?? ''}> must have <CNPJ> or <CPF>, not both.`);
  }
  const cnpj = element.match('CNPJ', CNPJ, 'a CNPJ with 14 digits or uppercase letters, without punctuation');
  if (cnpj !== undefined) return { type: 'CNPJ', value: cnpj };
  const cpf = element.match('CPF', CPF, 'a CPF with 11 digits, without punctuation');
  if (cpf !== undefined) return { type: 'CPF', value: cpf };
  return undefined;
}

/** Like {@link findBrazilianTaxId}, but one of them is required. */
export function readBrazilianTaxId(element: XmlElement): BrazilianTaxId {
  const taxId = findBrazilianTaxId(element);
  if (taxId === undefined) {
    throw element.invalid('CNPJ', `Missing required field <CNPJ> or <CPF> in <${element.path.split('/').pop() ?? ''}>.`);
  }
  return taxId;
}
