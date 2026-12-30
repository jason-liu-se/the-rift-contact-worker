import { TURNSTILE_TIMEOUT_MS } from '../config.ts';
import { getErrorCode, logFailure } from '../shared/logging.ts';
import { runWithAbortTimeout } from '../shared/timeout.ts';

const SITEVERIFY_URL =
	'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_TOKEN_CHARACTERS = 2048;

export interface TurnstileSettings {
	secretKey: string;
	hostnames: string[];
	/** Empty only with Cloudflare's test keys, which don't return an action. */
	action: string;
}

interface SiteverifyResult {
	success?: unknown;
	hostname?: unknown;
	action?: unknown;
	'error-codes'?: unknown;
}

/** Whether Cloudflare confirms the token. Any failure to ask counts as no. */
export async function isTokenValid(
	token: unknown,
	visitorIp: string | undefined,
	settings: TurnstileSettings
): Promise<boolean> {
	if (
		typeof token !== 'string' ||
		!token ||
		token.length > MAX_TOKEN_CHARACTERS
	) {
		logFailure('turnstile', 'INVALID_TOKEN');
		return false;
	}
	try {
		const result = await fetchSiteverifyResult(
			token,
			visitorIp,
			settings.secretKey
		);
		const problem = findProblem(result, settings);
		if (problem) {
			logFailure('turnstile', problem);
		}
		return !problem;
	} catch (error) {
		logFailure('turnstile', getErrorCode(error));
		return false;
	}
}

async function fetchSiteverifyResult(
	token: string,
	visitorIp: string | undefined,
	secretKey: string
): Promise<SiteverifyResult> {
	return runWithAbortTimeout(TURNSTILE_TIMEOUT_MS, async (signal) => {
		const response = await fetch(SITEVERIFY_URL, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				secret: secretKey,
				response: token,
				remoteip: visitorIp
			}),
			signal
		});
		return (await response.json<SiteverifyResult | null>()) ?? {};
	});
}

function findProblem(
	result: SiteverifyResult,
	{ hostnames, action }: TurnstileSettings
): string | undefined {
	if (result.success !== true) {
		return Array.isArray(result['error-codes'])
			? result['error-codes'].join(',') || 'REFUSED'
			: 'REFUSED';
	}
	if (
		typeof result.hostname !== 'string' ||
		!hostnames.includes(result.hostname)
	) {
		return 'WRONG_HOSTNAME';
	}
	return (result.action ?? '') === action ? undefined : 'WRONG_ACTION';
}
