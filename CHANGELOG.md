# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-12-22

### Added

- `parseNfse`: NFS-e Nacional (root `<NFSe>`, leiaute 1.02): identification, issuer, provider with its
  Simples Nacional status (`opSimpNac`, `regApTribSN`, `regEspTrib`), taker, service codes, amounts,
  IBS/CBS declared in the DPS and calculated by the national system. Also reads `regApIBSCBSSN`
  (announced by NT SE/CGNFS-e 009) when present.
- `parseDocument`: reads either an NF-e or an NFS-e and returns `{ kind, nfe | nfse }`.
- Error codes `NOT_NFSE` and `UNSUPPORTED_DOCUMENT`.

## [0.2.0] - 2026-12-22

### Added

- Imposto Seletivo: item `IS` in the NT 2026.013-RTC v1.00 layout (`gIS`, with `gInfAlcool`, `gRed`
  and `gTribRegular`) and in the earlier NT 2025.002 layout, plus the `ISTot` total
  (`item.taxes.selectiveTax`, `totals.selectiveTax`).
- IBS/CBS item groups: presumed credit (`gCredPresOper`, `gCredPresIBSZFM`), credit reversal
  (`gEstornoCred`) and government purchase composition (`gTribCompraGov`).
- Government purchase identification (`ide/gCompraGov`, `nfe.governmentPurchase`).

## [0.1.0] - 2026-12-22 (not published to npm)

### Added

- `parseNfe(input, options?)`: reads an NF-e modelo 55 (`<nfeProc>` or `<NFe>`, string or UTF-8 bytes)
  into a typed object. Runs in the browser and in Node.js 22+.
- Identification, issuer (with `CRT` and `tpRegimeIBSCBS`), recipient, items (product, ICMS, IPI,
  PIS, COFINS), totals (`ICMSTot`) and authorization protocol.
- Tax reform fields from NT 2025.002-RTC v1.61 and NT 2026.005 v1.01: item `IBSCBS` (standard,
  monophasic, credit transfer and competence adjustment groups, `gTribSN`), `IBSCBSTot`, `vNFTot`
  and `cAtivSN`.
- Alphanumeric CNPJ and access keys (NT 2026.004).
- Safety for untrusted input: size limit (`maxBytes`, 1 MiB by default), DOCTYPE/ENTITY refused,
  strict well-formedness, typed `NfeParseError` with `code` and `path`.
