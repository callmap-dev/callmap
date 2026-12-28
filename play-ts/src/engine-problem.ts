/** A reason that the user can act on. The engine gives its text to the host with no change. */
export class EngineProblem extends Error {
  override readonly name = 'EngineProblem';
  /** The addresses of this machine that the user can allow. */
  readonly refusedAddresses: readonly string[];

  constructor(message: string, refusedAddresses: readonly string[] = []) {
    super(message);
    this.refusedAddresses = refusedAddresses;
  }
}

export const textOfError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
