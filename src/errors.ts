/**
 * Why a document was rejected.
 *
 * - `INPUT_TOO_LARGE`: larger than `maxBytes`.
 * - `INVALID_ENCODING`: bytes that are not valid UTF-8, or a declared encoding other than UTF-8.
 * - `DOCTYPE_NOT_ALLOWED`: has a `<!DOCTYPE>` or `<!ENTITY>` declaration (never present in an NF-e).
 * - `INVALID_XML`: not well-formed XML.
 * - `NOT_NFE`: well-formed XML, but not an `<nfeProc>` or `<NFe>` document ({@link parseNfe}).
 * - `NOT_NFSE`: well-formed XML, but not an `<NFSe>` document ({@link parseNfse}).
 * - `UNSUPPORTED_DOCUMENT`: neither an NF-e nor an NFS-e ({@link parseDocument}).
 * - `UNSUPPORTED_MODEL`: an NF-e layout document of another model (e.g. NFC-e, modelo 65).
 * - `INVALID_NFE`: a required field is missing, repeated or has an invalid value (NF-e or NFS-e).
 */
export type NfeParseErrorCode =
  | 'INPUT_TOO_LARGE'
  | 'INVALID_ENCODING'
  | 'DOCTYPE_NOT_ALLOWED'
  | 'INVALID_XML'
  | 'NOT_NFE'
  | 'NOT_NFSE'
  | 'UNSUPPORTED_DOCUMENT'
  | 'UNSUPPORTED_MODEL'
  | 'INVALID_NFE';

/** Thrown by {@link parseNfe}, {@link parseNfse} and {@link parseDocument} for any input they cannot read. */
export class NfeParseError extends Error {
  override readonly name = 'NfeParseError';
  readonly code: NfeParseErrorCode;
  /** Slash-separated path of the offending element, e.g. `NFe/infNFe/emit/CRT`, when there is one. */
  readonly path: string | undefined;

  constructor(code: NfeParseErrorCode, message: string, path?: string) {
    super(message);
    this.code = code;
    this.path = path;
  }
}
