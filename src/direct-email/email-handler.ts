import { addressParser } from 'postal-mime';

import {
	buildDirectEmailCopy,
	type OriginalEmail
} from '../notifications/admin-copy.ts';
import {
	AFTER_FORWARD_BUDGET_MS,
	DIRECT_EMAIL_DISCORD_BUDGET_MS,
	FORM_ADDRESS,
	MAX_PARSED_EMAIL_BYTES,
	RAW_READ_TIMEOUT_MS,
	SUPPORT_ADDRESS
} from '../config.ts';
import { postToDiscord } from '../notifications/discord.ts';
import { getErrorCode, logFailure } from '../shared/logging.ts';
import { withTimeout } from '../shared/timeout.ts';

/** Blue, to tell these from the form's violet. */
const DIRECT_EMAIL_COLOR = 0x2f80ed;

/** Any secret can be missing at runtime, whatever the generated types say. */
export type EmailEnv = Pick<Env, 'EMAIL'> &
	Partial<
		Pick<Env, 'SUPPORT_INBOX' | 'ADMIN_COPY_EMAIL' | 'DISCORD_WEBHOOK_URL'>
	>;

/**
 * Forwards an email to the support inbox, then tells Discord and the admin.
 * Throws only if the forward fails, so the sender's server retries. Throwing
 * after the forward would deliver the email twice.
 */
export async function handleEmail(
	message: ForwardableEmailMessage,
	env: EmailEnv
): Promise<void> {
	if (message.to.toLowerCase() !== SUPPORT_ADDRESS) {
		logFailure('recipient', 'UNEXPECTED_RECIPIENT');
		message.setReject("This address doesn't accept email.");
		return;
	}
	if (!env.SUPPORT_INBOX) {
		logFailure('config', 'SUPPORT_INBOX');
		throw new Error('SUPPORT_INBOX is not set');
	}

	const copyRecipient = findCopyRecipient(message, env);
	// The raw email can only be read once, and Cloudflare only documents reading
	// it before the forward.
	const original = copyRecipient ? await readOriginal(message) : undefined;

	await forwardToInbox(message, env.SUPPORT_INBOX);
	const deadline = Date.now() + AFTER_FORWARD_BUDGET_MS;

	await announceOnDiscord(env.DISCORD_WEBHOOK_URL);
	if (copyRecipient && original) {
		await sendCopy(env.EMAIL, copyRecipient, original, deadline);
	}
}

async function forwardToInbox(
	message: ForwardableEmailMessage,
	supportInbox: string
): Promise<void> {
	try {
		await message.forward(supportInbox);
	} catch (error) {
		const code = getErrorCode(error);
		logFailure('forward', code);
		// No cause: Cloudflare logs uncaught errors, and its message can contain
		// addresses.
		// eslint-disable-next-line preserve-caught-error
		throw new Error(`Forward failed: ${code}`);
	}
}

async function announceOnDiscord(webhookUrl?: string): Promise<void> {
	try {
		await postToDiscord(
			webhookUrl,
			{
				title: `New email to ${SUPPORT_ADDRESS}`,
				color: DIRECT_EMAIL_COLOR,
				sentAt: new Date()
			},
			DIRECT_EMAIL_DISCORD_BUDGET_MS
		);
	} catch (error) {
		logFailure('discord', getErrorCode(error));
	}
}

async function sendCopy(
	emailBinding: SendEmail,
	adminEmail: string,
	original: OriginalEmail,
	deadline: number
): Promise<void> {
	try {
		const copy = await buildDirectEmailCopy(adminEmail, original);
		await withTimeout(emailBinding.send(copy), deadline - Date.now());
	} catch (error) {
		logFailure('copy', getErrorCode(error));
	}
}

async function readOriginal(
	message: ForwardableEmailMessage
): Promise<OriginalEmail> {
	if (message.rawSize > MAX_PARSED_EMAIL_BYTES) {
		return { status: 'too-big' };
	}
	try {
		const content = await withTimeout(
			new Response(message.raw).arrayBuffer(),
			RAW_READ_TIMEOUT_MS
		);
		return { status: 'read', content };
	} catch (error) {
		logFailure('read', getErrorCode(error));
		return { status: 'unreadable' };
	}
}

/**
 * The admin's address, or undefined if a copy isn't wanted or could loop. Never
 * throws: this runs before the forward, which nothing may block.
 */
function findCopyRecipient(
	message: ForwardableEmailMessage,
	env: EmailEnv
): string | undefined {
	const adminEmail = env.ADMIN_COPY_EMAIL;
	if (!adminEmail) {
		return undefined;
	}
	try {
		const ownAddresses = [
			adminEmail,
			env.SUPPORT_INBOX,
			SUPPORT_ADDRESS,
			FORM_ADDRESS
		].map((address) => address?.trim().toLowerCase());
		const couldLoop =
			isAutomatic(message.headers) ||
			getSenders(message).some((sender) => ownAddresses.includes(sender));
		return couldLoop ? undefined : adminEmail;
	} catch (error) {
		logFailure('copy', getErrorCode(error));
		return undefined;
	}
}

function isAutomatic(headers: Headers): boolean {
	const autoSubmitted = headers.get('Auto-Submitted');
	return autoSubmitted !== null && !/^\s*no\s*(;|$)/i.test(autoSubmitted);
}

function getSenders(message: ForwardableEmailMessage): string[] {
	const fromHeader = addressParser(message.headers.get('From') ?? '', {
		flatten: true
	});
	return [
		message.from,
		...fromHeader.map(({ address }) => address ?? '')
	].map((address) => address.trim().toLowerCase());
}
