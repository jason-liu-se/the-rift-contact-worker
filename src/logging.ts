type Step = 'config' | 'recipient' | 'read' | 'forward' | 'discord' | 'copy';

/**
 * Logs a failed step. Pass only codes and names we chose: anything from the
 * email, and any library error message, can contain personal information.
 */
export function logFailure(step: Step, code: string | number): void {
	console.error(JSON.stringify({ step, code }));
}

/** An error's code or class name, never its message. */
export function getErrorCode(error: unknown): string {
	if (!(error instanceof Error)) {
		return 'UNKNOWN';
	}
	const code = 'code' in error ? error.code : undefined;
	return typeof code === 'string' && /^[A-Z_]{1,60}$/.test(code)
		? code
		: error.name;
}
