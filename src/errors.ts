/**
 * Why a document was rejected.
 *
 * - `INPUT_TOO_LARGE`: larger than `maxBytes`.
 * - `INVALID_ENCODING`: bytes that are not valid UTF-8, or a declared encoding other than UTF-8.
 * - `DOCTYPE_NOT_ALLOWED`: has a `<!DOCTYPE>` or `<!ENTITY>` declaration (never present in an NF-e).
 * - `INVALID_XML`: not well-formed XML.
 * - `NOT_NFE`: well-formed XML, but not an `<nfeProc>` or `<NFe>` document.
 * - `UNSUPPORTED_MODEL`: an NF-e layout document of another model (e.g. NFC-e, modelo 65).
 * - `INVALID_NFE`: a required field is missing, repeated or has an invalid value.
 */
export type NfeParseErrorCode =
  | 'INPUT_TOO_LARGE'
  | 'INVALID_ENCODING'
  | 'DOCTYPE_NOT_ALLOWED'
  | 'INVALID_XML'
  | 'NOT_NFE'
  | 'UNSUPPORTED_MODEL'
  | 'INVALID_NFE';

/** Thrown by {@link parseNfe} for any input it cannot turn into an {@link Nfe}. */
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
