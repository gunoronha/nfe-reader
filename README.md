# nfe-reader

[![npm](https://img.shields.io/npm/v/nfe-reader)](https://www.npmjs.com/package/nfe-reader)
[![CI](https://github.com/gunoronha/nfe-reader/actions/workflows/ci.yml/badge.svg)](https://github.com/gunoronha/nfe-reader/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/nfe-reader)](LICENSE)

**Read Brazilian NF-e (modelo 55) and NFS-e Nacional XML into typed objects, including the IBS/CBS fields of the tax reform.**

`nfe-reader` is a small set of functions: give it the XML of an NF-e (goods) or of an NFS-e Nacional
(services) and get back a plain, fully typed object.
It runs in the browser and in Node.js, never loses a cent (money stays as the exact decimal string
from the XML), and treats every file as untrusted input.

```ts
import { parseNfe } from 'nfe-reader';

const nfe = parseNfe(xml); // string or Uint8Array

nfe.accessKey;                 // '41270298765432000198550010000045671876543214'
nfe.issuer.taxRegimeCode;      // '1'  -> <CRT>: Simples Nacional
nfe.issuer.ibsCbsRegimeType;   // '1'  -> <tpRegimeIBSCBS>: opted for the regular IBS/CBS regime
nfe.items[0].taxes.ibsCbs;
// {
//   cst: '000',
//   classificationCode: '000001',
//   calculation: {
//     kind: 'standard',
//     baseAmount: '1250.00',
//     ibsState: { rate: '0.0500', amount: '0.63' },
//     ibsMunicipal: { rate: '0.0500', amount: '0.63' },
//     ibsAmount: '1.26',
//     cbs: { rate: '8.8000', amount: '110.00' }
//   }
// }
nfe.totals.ibsCbs?.cbs?.amount; // '110.00'  -> <IBSCBSTot><gCBS><vCBS>
nfe.totals.totalWithIbsCbsIs;   // '1361.26' -> <vNFTot>
```

> Status: **0.2, early.** The tax reform layout is still changing; see [Sources](#sources) for the
> exact technical notes this version follows.

## Why

From 2026 on, an NF-e carries the new IBS and CBS taxes (Lei Complementar 214/2025) in new XML
groups. Purchase-side tools need these fields typed and reliable. One case: a buyer only gets full
IBS/CBS credit from a Simples Nacional supplier that opted for the regular regime, and that option
travels in the supplier's own NF-e (`<tpRegimeIBSCBS>`). The public CNPJ data does not have it.

`nfe-reader` is the reading layer for that kind of tool:

- **Typed.** Every field has an English name and JSDoc that cites the original tag (`taxRegimeCode` → `<CRT>`).
- **Browser and Node.** No Node.js APIs in the library. Files never have to leave the user's machine.
- **Reform-ready.** Reads `<IBSCBS>` per item (including presumed credit and credit reversal), `<IBSCBSTot>`, `<vNFTot>`, `<tpRegimeIBSCBS>`, `<cAtivSN>`, `<gTribSN>` and the Imposto Seletivo (`<IS>`, `<ISTot>`).
- **Exact money.** Values, rates and quantities are strings such as `"1250.00"`, never `number`.
- **Safe on untrusted input.** Size limit, no DTD (no entity expansion, no XXE) and clear errors for anything that is not a well-formed NF-e.

## Install

```bash
npm install nfe-reader
```

ESM only. Works in modern browsers and in Node.js 22+.

## Usage

### Node.js

```ts
import { readFile } from 'node:fs/promises';
import { parseNfe } from 'nfe-reader';

const nfe = parseNfe(await readFile('35261212ABC34501DE35550010000001231123456781-procNFe.xml'));
```

### Browser (file input)

```ts
import { parseNfe, NfeParseError } from 'nfe-reader';

input.addEventListener('change', async () => {
  for (const file of input.files ?? []) {
    try {
      const nfe = parseNfe(new Uint8Array(await file.arrayBuffer()));
      console.log(nfe.issuer.name, nfe.totals.icms.invoiceTotal);
    } catch (error) {
      if (error instanceof NfeParseError) console.warn(file.name, error.code, error.message);
      else throw error;
    }
  }
});
```

### Supplier regime

```ts
const { taxRegimeCode, ibsCbsRegimeType } = nfe.issuer;

const simplesNacional = taxRegimeCode === '1' || taxRegimeCode === '2'; // <CRT>
const optedForRegularIbsCbs = ibsCbsRegimeType === '1';                 // <tpRegimeIBSCBS>, NT 2026.005
```

A Simples Nacional issuer without the regular regime reports IBS/CBS in `<gTribSN>` instead of
`<gIBSCBS>`: read it from `item.taxes.ibsCbs.simplesNacional` and `totals.ibsCbs.simplesNacional`.
This library only reads the document. It does not decide who is entitled to which credit.

### Services: NFS-e Nacional

```ts
import { parseDocument, parseNfse } from 'nfe-reader';

const nfse = parseNfse(xml); // root <NFSe>, namespace http://www.sped.fazenda.gov.br/nfse

nfse.provider.simplesNacionalStatus;   // '3' -> <opSimpNac>: Simples Nacional ME/EPP
nfse.provider.ibsCbsSimplesAssessment; // <regApIBSCBSSN>: undefined until it reaches production (below)
nfse.ibsCbs?.calculated?.cbs?.amount;  // '176.00' -> <totCIBS><gCBS><vCBS>, calculated by the national system

// Don't know which one a file is? parseDocument reads both:
const doc = parseDocument(bytes);      // { kind: 'nfe', nfe } | { kind: 'nfse', nfse }
```

Unlike the NF-e, the NFS-e in production (leiaute 1.02) **does not say yet whether a Simples Nacional
provider opted for the regular IBS/CBS regime**. NT SE/CGNFS-e 009 announces `<regApIBSCBSSN>` for
that; it is not in the 1.02 XSD, so `ibsCbsSimplesAssessment` is read when present and is absent
today.

### Money

Decimal strings keep the exact value. Convert them with a decimal library, or to integer cents for
2-decimal amounts:

```ts
const toCents = (value: string): bigint => {
  const [units, fraction = ''] = value.split('.');
  return BigInt(units + fraction.padEnd(2, '0').slice(0, 2));
};

toCents(nfe.totals.icms.invoiceTotal); // 125000n
```

## API

### `parseNfe(input, options?)`, `parseNfse(input, options?)`, `parseDocument(input, options?)`

| Parameter | Type | |
|-----------|------|--|
| `input` | `string \| Uint8Array` | The XML. Bytes must be UTF-8 (the NF-e encoding). |
| `options.maxBytes` | `number` | Reject larger inputs. Default `DEFAULT_MAX_BYTES` (1 MiB). |

`parseNfe` accepts `<nfeProc>` (NF-e plus authorization protocol, the file you usually receive) or a
bare `<NFe>` and returns an [`Nfe`](src/types.ts). `parseNfse` accepts `<NFSe>` (NFS-e Nacional) and
returns an [`Nfse`](src/nfse-types.ts). `parseDocument` accepts either and returns
`{ kind: 'nfe', nfe }` or `{ kind: 'nfse', nfse }`, parsing the XML once. All three throw
`NfeParseError`.

### `NfeParseError`

| `code` | When |
|--------|------|
| `INPUT_TOO_LARGE` | Larger than `maxBytes`. |
| `INVALID_ENCODING` | Bytes that are not valid UTF-8, or a declared encoding other than UTF-8. |
| `DOCTYPE_NOT_ALLOWED` | A `<!DOCTYPE>` or `<!ENTITY>` declaration. An NF-e never has one. |
| `INVALID_XML` | Not well-formed XML (the message gives line and column). |
| `NOT_NFE` | Well-formed XML, but not `<nfeProc>` / `<NFe>` (`parseNfe`). |
| `NOT_NFSE` | Well-formed XML, but not `<NFSe>` (`parseNfse`). |
| `UNSUPPORTED_DOCUMENT` | Neither an NF-e nor an NFS-e Nacional (`parseDocument`). |
| `UNSUPPORTED_MODEL` | `<mod>` is not `55` (e.g. an NFC-e). |
| `INVALID_NFE` | A required field is missing, repeated or malformed (NF-e or NFS-e). `error.path` points at it, e.g. `NFe/infNFe/det[2]/prod/vProd`. |

Error messages quote at most 40 characters of the offending value.

### What you get

| Field | Tag |
|-------|-----|
| `accessKey`, `layoutVersion` | `<infNFe Id>` (without `NFe`), `<infNFe versao>` |
| `model`, `series`, `number`, `issuedAt` | `<ide>`: `mod`, `serie`, `nNF`, `dhEmi` |
| `operationNature`, `operationType`, `purpose`, `environment` | `<ide>`: `natOp`, `tpNF`, `finNFe`, `tpAmb` |
| `governmentPurchase` | `<ide><gCompraGov>`: `tpEnteGov`, `pRedutor`, `tpOperGov`, `refDFeAnt` |
| `issuer` | `<emit>`: `CNPJ`/`CPF`, `xNome`, `xFant`, `IE`, `enderEmit` (`cMun`, `xMun`, `UF`), `CRT`, `tpRegimeIBSCBS` |
| `recipient` | `<dest>`: `CNPJ`/`CPF`/`idEstrangeiro`, `xNome`, `IE`, `enderDest` |
| `items[]` | `<det>`: `nItem`, `prod` (`cProd`, `xProd`, `NCM`, `CFOP`, `uCom`, `qCom`, `vUnCom`, `vProd`, `vFrete`, `vSeg`, `vDesc`, `vOutro`, `cAtivSN`) |
| `items[].taxes` | `<imposto>`: `ICMS`, `IPI`, `PIS`, `COFINS` (main fields), `IS` and `IBSCBS` |
| `items[].taxes.selectiveTax` | `<IS>`: `CSTIS`, `cClassTribIS` and `gIS` (`vBCIS`, `pIS`, `adRemIS`, `uTrib`, `qTrib`, `vIS`, `gInfAlcool`, `gRed`, `gTribRegular`); the earlier layout without `gIS` is read too |
| `items[].taxes.ibsCbs` | `CST`, `cClassTrib`, `indDoacao`, the calculation group (`gIBSCBS`, with `gTribRegular` and `gTribCompraGov` / `gIBSCBSMono` / `gTransfCred` / `gAjusteCompet`), `gTribSN`, `gEstornoCred` and the presumed credit (`gCredPresOper` / `gCredPresIBSZFM`) |
| `totals` | `<total>`: `ICMSTot`, `ISTot`, `IBSCBSTot` (`vBCIBSCBS`, `gIBS`, `gCBS`, `gMono`, `gEstornoCred`, `gTribSN`) and `vNFTot` |
| `protocol` | `<protNFe><infProt>`: `chNFe`, `dhRecbto`, `nProt`, `cStat`, `xMotivo` |

Optional tags come back as `undefined` (the property is omitted). Fields that later versions of the
technical note made mandatory are optional here, so older documents still parse.

`protocol` only tells you what the file says. `cStat` `100` and `150` mean authorized, but the file
can be edited: to trust a document, check its status at SEFAZ and validate its signature. This
library does neither.

## Safety

The XML is treated as untrusted data:

- **Size limit** before any parsing (`maxBytes`, 1 MiB by default).
- **No DTD**, so no internal entity expansion ("billion laughs") and no external entities (XXE). The
  parser never fetches anything.
- **Strict well-formedness** ([fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser)
  validator), one root element, only the five predefined entities and valid character references.
- **No prototype pollution**: tags such as `__proto__` are rejected, and the tree is only read
  through own properties.
- **Shape checks** on every field read: a repeated group where the layout allows one, or text where a
  group is expected, is an error rather than a silent wrong answer.

## Sources

Tag names, IDs, occurrences and value lists were read from the official documents on the Portal
Nacional da NF-e ([nfe.fazenda.gov.br](https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=04BIflQt1aY=)),
as published on 22 December 2026:

| Document | Used for |
|----------|----------|
| **NT 2025.002-RTC v1.61** (published 2026-12-09) | `IBSCBS` (group UB), `IBSCBSTot` (group W03), `vNFTot`, `gCompraGov` (BB01) |
| **NT 2026.013-RTC v1.00** (published 2026-12-18, production 2027-02-02) | Imposto Seletivo: `IS` / `gIS` (UB01 to UB11f), `ISTot` |
| **NT 2026.005 v1.01** (published 2026-12-02, production 2026-12-14) | `tpRegimeIBSCBS` (C21a), `cAtivSN` (I17d), `gTribSN` (UB115a, W59h) |
| **NT 2024.001 v1.20** | `CRT` values 1 to 4 |
| **NT 2026.004 v1.01** | CNPJ and access key are alphanumeric |
| **MOC 7.0**, Anexo I and Visão Geral | Base layout 4.00 (`ide`, `emit`, `dest`, `det`, `ICMSTot`), `nfeProc` and `protNFe` |
| **NFS-e Nacional, Anexo I v1.02** (2026-12-10) and **XSD v1.02** (2026-12-08), [gov.br/nfse](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual) | Every NFS-e tag: `infNFSe`, `emit`, `valores`, `IBSCBS` (calculated), `DPS/infDPS` (`prest/regTrib`, `toma`, `serv`, `IBSCBS` declared) |
| **NT SE/CGNFS-e 009 v1.02** (2026-10-23) | `regApIBSCBSSN` and `opSimpNac` = 4, announced but not in the 1.02 XSD |

**Not confirmed:**

- The XSD schema package (PL) that implements NT 2025.002 v1.61 was not checked. The parser follows
  the NT tables and reads tags by name, not by position, and it does not validate against the XSD.
- The format of `competApur` (7 characters) is passed through unchanged; its exact pattern was not
  checked.
- When NT SE/CGNFS-e 009's Simples Nacional fields (`regApIBSCBSSN`, `cAtvSN`, `vReceitaBrutaSN`) reach
  production: their implementation date could not be read from the NT.

## Limitations

- **NF-e modelo 55 and NFS-e Nacional only.** NFC-e (65), municipal NFS-e layouts (ABRASF and others), CT-e
  and events (cancellation, CC-e...) are out of scope.
- **NFS-e:** reads identification, issuer, provider (with its Simples Nacional status), taker, service
  codes, amounts and both IBS/CBS groups. Not read: intermediary, foreign trade, events, construction
  and real estate groups, deductions (`vAjusteBC`), withholdings in detail.
- **Reading only.** No XSD validation, no signature check, no SEFAZ queries, no emission.
- **Not every field.** Out for now: monophasic details (only the item totals), the value lists of
  codes such as `cClassTrib` and `cCredPres` (codes come back as written), ICMS details beyond
  base/rate/amount/ST/Simples credit, transport, payment, additional info, references (`NFref`,
  `DFeReferenciado`, `gPagAntecipado`) and the remaining `<ide>` fields.
- **UTF-8 only**, as required for NF-e.
- **CDATA** content goes through the same entity decoding as normal text. NF-e files do not use CDATA
  in the fields read here.

## Alternatives

Other npm packages around NF-e, with different goals:

- [`@sinete/schemas`](https://www.npmjs.com/package/@sinete/schemas): types, decoder and validator
  generated from the official XSDs for several DF-e. Broader and stricter, and pre-alpha at the time of writing.
- [`djf-nfe`](https://www.npmjs.com/package/djf-nfe): a fluent NF-e XML reader.
- [`nfewizard-io`](https://www.npmjs.com/package/nfewizard-io), [`@brasil-fiscal/nfe`](https://www.npmjs.com/package/@brasil-fiscal/nfe):
  emission and SEFAZ web services.

Pick `nfe-reader` if you want one small function that returns a plain typed object with the reform
fields, in the browser or in Node.

## Contributing

Requirements: Node.js 22+ and pnpm.

```bash
pnpm install
pnpm test        # vitest
pnpm typecheck
pnpm build
```

- Write the test first. Every field needs a "present" and an "absent" case.
- Fixtures in [`test/fixtures`](test/fixtures) are **synthetic**: fictitious companies (the issuer CNPJ
  `12ABC34501DE35` is the Receita Federal's public example), illustrative rates, fake signatures.
  **Never commit a real NF-e**: they contain other people's tax data.
- Cite the technical note and field ID in the JSDoc of every new field.

## License

[MIT](LICENSE)
