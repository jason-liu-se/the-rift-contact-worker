import { vi } from 'vitest';

import type { ContactEnv } from '../src/contact-form/contact-handler.ts';

export const VISITOR = 'sam.visitor@example.com';
export const SUPPORT_INBOX = 'shared-inbox@example.com';
export const ADMIN_EMAIL = 'admin@example.com';
export const WEBHOOK_URL = 'https://discord.example.com/api/webhooks/1/token';

interface FakeEmailOptions {
	from?: string;
	to?: string;
	headers?: Record<string, string>;
	/** MIME headers and body, after the headers above. */
	content?: string;
	raw?: ReadableStream<Uint8Array>;
	rawSize?: number;
}

export function createFakeEmail(options: FakeEmailOptions = {}) {
	const headers = new Headers({
		From: `Sam <${options.from ?? VISITOR}>`,
		Subject: 'Private subject',
		...options.headers
	});
	const headerLines = [...headers].map(
		([name, value]) => `${name}: ${value}`
	);
	const content =
		options.content ??
		'Content-Type: text/plain\r\n\r\nHi, how do I join?\r\n';
	const mime = new TextEncoder().encode(
		`${headerLines.join('\r\n')}\r\n${content}`
	);

	return {
		from: options.from ?? VISITOR,
		to: options.to ?? 'support@riftsmp.ca',
		headers,
		raw: options.raw ?? new Blob([mime]).stream(),
		rawSize: options.rawSize ?? mime.byteLength,
		canBeForwarded: true,
		setReject: vi.fn<ForwardableEmailMessage['setReject']>(),
		forward: vi
			.fn<ForwardableEmailMessage['forward']>()
			.mockResolvedValue({ messageId: 'forwarded' }),
		reply: async () => {
			throw new Error('The Worker never replies');
		}
	} satisfies ForwardableEmailMessage;
}

export function createFakeEnv(overrides: Partial<ContactEnv> = {}) {
	const send = vi
		.fn<(email: EmailMessageBuilder) => Promise<EmailSendResult>>()
		.mockResolvedValue({ messageId: 'sent' });
	const env: ContactEnv = {
		EMAIL: { send } as unknown as SendEmail,
		SUPPORT_INBOX,
		ADMIN_COPY_EMAIL: ADMIN_EMAIL,
		DISCORD_WEBHOOK_URL: WEBHOOK_URL,
		TURNSTILE_SECRET_KEY: 'turnstile-secret',
		ALLOWED_ORIGINS: 'https://riftsmp.ca',
		TURNSTILE_HOSTNAMES: 'riftsmp.ca',
		TURNSTILE_ACTION: 'contact',
		CONTACT_LIMITER: { limit: async () => ({ success: true }) },
		...overrides
	};
	return { env, send };
}
