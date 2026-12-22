# CLAUDE.md — nfe-reader

Public open-source library that reads Brazilian NF-e (modelo 55) and NFS-e Nacional XML into typed
objects, including the IBS/CBS tax reform fields. Everything public-facing (code, messages, README, commits) is in
**English**.

## Commands

| Task | Command |
|------|---------|
| Install | `pnpm install` (pnpm only) |
| Tests | `pnpm test` (vitest) |
| Types | `pnpm typecheck` |
| Build | `pnpm build` → `dist/` |

## Layout

```
src/
  index.ts       # public API (parseNfe, parseNfse, parseDocument, NfeParseError, types, DEFAULT_MAX_BYTES)
  types.ts       # output model; JSDoc cites the original tag and layout ID
  errors.ts      # NfeParseError + codes
  xml.ts         # untrusted XML → tree: size limit, no DTD, well-formedness, entity decoding
  element.ts     # XmlElement: path-aware, shape-checked reads (text, decimal, oneOf, children)
  parse.ts       # parseNfe: root, ide, emit, dest, totals, protocol
  items.ts       # det → Item (prod, ICMS, IPI, PIS, COFINS)
  ibs-cbs.ts     # IBSCBS (UB12) and IBSCBSTot (W34)
  selective-tax.ts # IS (UB01): Imposto Seletivo, NT 2026.013 layout and the earlier one
  nfse.ts        # parseNfse: NFS-e Nacional (Anexo I / XSD 1.02, gov.br/nfse); types in nfse-types.ts
  document.ts    # parseDocument: NF-e or NFS-e by root element
  tax-id.ts      # CNPJ/CPF reading shared by NF-e and NFS-e
test/fixtures/   # SYNTHETIC NF-e files (fictitious data) used by the tests
```

## Rules

- The library must run in the browser: no `node:*` imports, `Buffer` or `process` in `src/` (only in
  tests). `tsconfig.build.json` has no Node types and `browser-safe.test.ts` checks the imports.
- Money, rates and quantities are `Decimal` (exact string from the XML), never `number`.
- No `any`. Use `unknown` + type guards. Read the tree only through `XmlElement`.
- TDD: write the test first; every field needs a present and an absent case.
- Tag names come from the official technical notes (nfe.fazenda.gov.br; NFS-e: gov.br/nfse Anexo I and
  XSD). Never guess a tag. Cite the
  NT and field ID in the JSDoc and update the README "Sources" section.
- Never commit a real NF-e: it carries real companies' tax data. Fixtures are synthetic.
- The repository is public and the package is published on npm as `nfe-reader`. The closed product
  built on it (a page in its own private repo) must never be added here.
- Release: bump the version, date the CHANGELOG entry, commit, tag `vX.Y.Z`, push, then
  `npm publish` (its `prepublishOnly` runs typecheck, tests and build).
- Bump `version` in `package.json` and update `CHANGELOG.md` on every release
  (patch for fixes, minor for new fields).
