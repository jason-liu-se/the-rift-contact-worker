export function sleep(durationMs: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, durationMs));
}

/** Stops waiting after `timeoutMs`; the work itself can't be cancelled. */
export async function withTimeout<T>(
	work: Promise<T>,
	timeoutMs: number
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			reject(new DOMException('Timed out', 'TimeoutError'));
		}, timeoutMs);
	});
	try {
		return await Promise.race([work, timeout]);
	} finally {
		clearTimeout(timer);
	}
}

/** Aborts the signal passed to `run` after `timeoutMs`. */
export async function runWithAbortTimeout<T>(
	timeoutMs: number,
	run: (signal: AbortSignal) => Promise<T>
): Promise<T> {
	const abortController = new AbortController();
	const timer = setTimeout(() => abortController.abort(), timeoutMs);
	try {
		return await run(abortController.signal);
	} finally {
		clearTimeout(timer);
	}
}
