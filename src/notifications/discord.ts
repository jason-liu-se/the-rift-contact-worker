import {
	DISCORD_ATTEMPT_TIMEOUT_MS,
	DISCORD_MAX_ATTEMPTS,
	DISCORD_RETRY_DELAY_MS
} from '../config.ts';
import { getErrorCode, logFailure } from '../shared/logging.ts';
import { runWithAbortTimeout, sleep } from '../shared/timeout.ts';

/** Shown as a card. Never put personal details in one. */
export interface DiscordNotice {
	title: string;
	/** The card's edge, as `0xRRGGBB`. */
	color: number;
	fields?: [name: string, value: string][];
	sentAt: Date;
}

type AttemptResult =
	| { status: 'posted' }
	| { status: 'rejected'; code: number }
	| { status: 'retryable'; code: string | number; retryDelayMs: number };

/**
 * Posts to the private channel, retrying temporary failures until `budgetMs`
 * runs out. Never throws: a failure is logged and the message is dropped.
 */
export async function postToDiscord(
	webhookUrl: string | undefined,
	notice: DiscordNotice,
	budgetMs: number,
	ref?: string
): Promise<void> {
	if (!webhookUrl) {
		logFailure('config', 'DISCORD_WEBHOOK_URL', ref);
		return;
	}

	const deadline = Date.now() + budgetMs;
	for (let attempt = 1; attempt <= DISCORD_MAX_ATTEMPTS; attempt++) {
		const timeoutMs = Math.min(
			DISCORD_ATTEMPT_TIMEOUT_MS,
			deadline - Date.now()
		);
		const result = await attemptPost(webhookUrl, notice, timeoutMs);
		if (result.status === 'posted') {
			return;
		}
		logFailure('discord', result.code, ref);

		const canRetry =
			result.status === 'retryable' &&
			attempt < DISCORD_MAX_ATTEMPTS &&
			Date.now() + result.retryDelayMs < deadline;
		if (!canRetry) {
			return;
		}
		await sleep(result.retryDelayMs);
	}
}

async function attemptPost(
	webhookUrl: string,
	notice: DiscordNotice,
	timeoutMs: number
): Promise<AttemptResult> {
	try {
		const response = await runWithAbortTimeout(timeoutMs, (signal) =>
			fetch(webhookUrl, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					username: 'Rift Contact',
					embeds: [toEmbed(notice)],
					allowed_mentions: { parse: [] }
				}),
				signal
			})
		);
		if (response.ok) {
			return { status: 'posted' };
		}
		if (response.status === 429 || response.status >= 500) {
			return {
				status: 'retryable',
				code: response.status,
				retryDelayMs: getRetryDelayMs(response)
			};
		}
		return { status: 'rejected', code: response.status };
	} catch (error) {
		return {
			status: 'retryable',
			code: getErrorCode(error),
			retryDelayMs: DISCORD_RETRY_DELAY_MS
		};
	}
}

/** An embed: unlike plain messages, Discord keeps each one visibly separate. */
function toEmbed({ title, color, fields = [], sentAt }: DiscordNotice) {
	return {
		title,
		color,
		fields: fields.map(([name, value]) => ({ name, value, inline: true })),
		footer: { text: 'Sent' },
		timestamp: sentAt.toISOString()
	};
}

function getRetryDelayMs(response: Response): number {
	const retryAfterSeconds = Number(response.headers.get('Retry-After'));
	return retryAfterSeconds > 0
		? retryAfterSeconds * 1000
		: DISCORD_RETRY_DELAY_MS;
}
