import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	ADMIN_EMAIL,
	createFakeEnv,
	SUPPORT_INBOX,
	VISITOR,
	WEBHOOK_URL
} from '../../test/fake-email.ts';
import { handleContactRequest, type ContactEnv } from './contact-handler.ts';

const VISITOR_IP = '203.0.113.7';
const TOKEN = 'visitor-token';
const EMAIL_QUESTION = {
	replyBy: 'email',
	contact: VISITOR,
	topic: 'Joining',
	message: 'Hi, how do I join?',
	turnstileToken: TOKEN
};
const DISCORD_QUESTION = {
	...EMAIL_QUESTION,
	replyBy: 'discord',
	contact: ' @Sam.Visitor '
};
const RETRY_MESSAGE =
	"That didn't go through. Try again in a minute, or email us at support@riftsmp.ca.";
const CAPTCHA_MESSAGE =
	"We couldn't check that you're a person. Try again, or email us at support@riftsmp.ca.";

const siteverify = vi.fn<typeof fetch>();
const discord = vi.fn<typeof fetch>();
const loggedErrors = vi.spyOn(console, 'error');

function respondWithJson(body: unknown): typeof fetch {
	return async () => Response.json(body);
}

const PASSED_CHECK = {
	success: true,
	hostname: 'riftsmp.ca',
	action: 'contact'
};

beforeEach(() => {
	vi.useFakeTimers({ now: new Date('2026-12-30T01:02:03Z') });
	vi.stubGlobal('fetch', ((url, request) =>
		url === WEBHOOK_URL
			? discord(url, request)
			: siteverify(url, request)) satisfies typeof fetch);
	siteverify.mockImplementation(respondWithJson(PASSED_CHECK));
	discord.mockImplementation(async () => new Response(null, { status: 204 }));
	loggedErrors.mockImplementation(() => undefined);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

function createRequest(body: unknown, init: RequestInit = {}): Request {
	return new Request('https://riftsmp.ca/api/contact', {
		method: 'POST',
		body: typeof body === 'string' ? body : JSON.stringify(body),
		...init,
		headers: {
			'Content-Type': 'application/json',
			Origin: 'https://riftsmp.ca',
			'CF-Connecting-IP': VISITOR_IP,
			...(init.headers as Record<string, string>)
		}
	});
}

/** Sends a request and waits for the work that follows the response. */
async function submit(request: Request, overrides: Partial<ContactEnv> = {}) {
	const { env, send } = createFakeEnv(overrides);
	const afterResponse: Promise<unknown>[] = [];
	const responding = handleContactRequest(request, env, {
		waitUntil: (work) => void afterResponse.push(work)
	});
	await vi.runAllTimersAsync();
	const response = await responding;
	await Promise.all(afterResponse);
	const body = await response.json<{
		ref: string;
		error: { code: string; message: string; fields?: unknown };
	}>();
	return { response, body, send };
}

function expectNothingSent(send: ReturnType<typeof createFakeEnv>['send']) {
	expect(send).not.toHaveBeenCalled();
	expect(discord).not.toHaveBeenCalled();
}

function getDiscordPosts(): unknown[] {
	return discord.mock.calls.map(([, request]) =>
		JSON.parse(request?.body as string)
	);
}

describe('accepted questions', () => {
	it('sends the email, copy, and notice for an email reply', async () => {
		const { response, body, send } = await submit(
			createRequest(EMAIL_QUESTION)
		);

		expect(response.status).toBe(200);
		expect(body).toEqual({
			ok: true,
			ref: expect.stringMatching(/^[2-9A-HJ-NP-Z]{4}$/)
		});
		const { ref } = body;
		const from = {
			name: 'The Rift contact form',
			email: 'form@riftsmp.ca'
		};
		expect(send.mock.calls.map(([email]) => email)).toEqual([
			{
				to: SUPPORT_INBOX,
				from,
				replyTo: VISITOR,
				subject: `The Rift: Joining (${ref})`,
				text: `Reply to: ${VISITOR} (email)
Topic: Joining
Sent: Dec 29, 2026, 8:02 PM EST
Reference: ${ref}
Source: Contact form on riftsmp.ca

Hi, how do I join?`,
				html: expect.stringContaining('Hi, how do I join?')
			},
			{
				to: ADMIN_EMAIL,
				from: { ...from, name: 'The Rift support copy' },
				replyTo: 'support@riftsmp.ca',
				subject: `[Copy] Joining (${ref})`,
				text: 'Answer this from the support inbox, not here.\n\nHi, how do I join?',
				html: expect.stringContaining('Hi, how do I join?')
			}
		]);
		expect(getDiscordPosts()).toEqual([
			{
				username: 'Rift Contact',
				embeds: [
					{
						title: 'New question',
						color: 0x7f00ff,
						fields: [
							{ name: 'Ref', value: ref, inline: true },
							{ name: 'Topic', value: 'Joining', inline: true },
							{ name: 'Reply by', value: 'Email', inline: true }
						],
						footer: { text: 'Sent' },
						timestamp: '2026-12-30T01:02:03.000Z'
					}
				],
				allowed_mentions: { parse: [] }
			}
		]);
	});

	it('sends the email and notice for a Discord reply', async () => {
		const { body, send } = await submit(createRequest(DISCORD_QUESTION));

		const { ref } = body;
		expect(send.mock.calls[0]![0]).toMatchObject({
			replyTo: 'support@riftsmp.ca',
			subject: `The Rift: Joining (${ref}), reply on Discord`,
			text: `Friend sam.visitor on Discord, then message them there.

Reply to: sam.visitor (Discord)
Topic: Joining
Sent: Dec 29, 2026, 8:02 PM EST
Reference: ${ref}
Source: Contact form on riftsmp.ca

Hi, how do I join?`
		});
		expect(JSON.stringify(getDiscordPosts())).toContain('"Discord"');
	});

	it('ignores fields the form does not have', async () => {
		const extraFields = {
			to: 'x@evil.example',
			from: 'x@evil.example',
			subject: 'Evil',
			ref: 'EVIL'
		};

		const { send } = await submit(
			createRequest({ ...EMAIL_QUESTION, ...extraFields })
		);

		expect(send).toHaveBeenCalledTimes(2);
		expect(JSON.stringify(send.mock.calls)).not.toMatch(/evil/i);
	});

	it('cleans the message but keeps its line breaks', async () => {
		const { send } = await submit(
			createRequest({
				...EMAIL_QUESTION,
				message: ' One\r\n\u0007Two\u0000 '
			})
		);

		expect(send.mock.calls[0]![0].text).toMatch(/\n\nOne\nTwo$/);
	});

	it("shows the visitor's HTML as text in both emails", async () => {
		const { send } = await submit(
			createRequest({
				...EMAIL_QUESTION,
				message: '<img src=x onerror="alert(1)">\n& more'
			})
		);

		for (const [email] of send.mock.calls) {
			expect(email.html).toContain(
				'&lt;img src=x onerror=&quot;alert(1)&quot;&gt;<br>&amp; more'
			);
			expect(email.html).not.toContain('<img');
		}
		expect(send).toHaveBeenCalledTimes(2);
	});

	it('succeeds when Discord and the copy fail', async () => {
		discord.mockRejectedValue(new TypeError('Network'));
		const { env, send } = createFakeEnv();
		send.mockResolvedValueOnce({ messageId: 'sent' }).mockRejectedValue(
			new Error('Failed')
		);

		const { response } = await submit(createRequest(EMAIL_QUESTION), {
			EMAIL: env.EMAIL
		});

		expect(response.status).toBe(200);
		expect(send).toHaveBeenCalledTimes(2);
		expect(discord).toHaveBeenCalledTimes(3);
	});

	it('skips only the copy when no admin is set', async () => {
		const { send } = await submit(createRequest(EMAIL_QUESTION), {
			ADMIN_COPY_EMAIL: undefined
		});

		expect(send).toHaveBeenCalledOnce();
		expect(discord).toHaveBeenCalledOnce();
	});
});

/** What's wrong, the changed fields, and the field and message to expect. */
type FieldCase = [string, Record<string, unknown>, string, string];

describe('field validation', () => {
	const EMAIL_ERROR = "That email doesn't look quite right.";
	const USERNAME_ERROR = "That Discord username doesn't look quite right.";

	it.each<FieldCase>([
		[
			'no reply method',
			{ replyBy: 'fax' },
			'replyBy',
			'Choose how we should reply.'
		],
		['no topic', { topic: undefined }, 'topic', 'Choose a topic.'],
		[
			'an unknown topic',
			{ topic: 'Joining\nBcc: x' },
			'topic',
			'Choose a topic.'
		],
		[
			'an empty message',
			{ message: ' \n\u0000 ' },
			'message',
			'Write something first.'
		],
		[
			'a message that is not text',
			{ message: ['Hi'] },
			'message',
			'Write something first.'
		],
		[
			'a long message',
			{ message: 'a'.repeat(4001) },
			'message',
			"That's a bit long. Keep it under 4000 characters."
		],
		...[
			'',
			'sam',
			'sam@localhost',
			'sam@example.com, x@example.com',
			'sam@example.com;x@example.com',
			'sam@example.com\r\nBcc: x@example.com',
			'sam@example.com\u0000',
			'sa m@example.com',
			'Sam <sam@example.com>',
			'sam@x@example.com',
			'sam..v@example.com',
			`${'a'.repeat(250)}@example.com`
		].map((contact): FieldCase => [
			`the email ${JSON.stringify(contact).slice(0, 50)}`,
			{ contact },
			'contact',
			EMAIL_ERROR
		]),
		...[
			'',
			'a',
			'@@sam',
			'sam..v',
			'sam v',
			'sam#1234',
			'sam\nv',
			'a'.repeat(33)
		].map((contact): FieldCase => [
			`the username ${JSON.stringify(contact)}`,
			{ replyBy: 'discord', contact },
			'contact',
			USERNAME_ERROR
		])
	])('refuses %s', async (_, change, field, message) => {
		const { response, body, send } = await submit(
			createRequest({ ...EMAIL_QUESTION, ...change })
		);

		expect(response.status).toBe(400);
		expect(body.error).toEqual({
			code: 'VALIDATION_FAILED',
			message,
			fields: { [field]: message }
		});
		expectNothingSent(send);
		expect(siteverify).not.toHaveBeenCalled();
	});

	it('reports every problem, with the first as the message', async () => {
		const { body } = await submit(createRequest({ replyBy: 'email' }));

		expect(body.error).toEqual({
			code: 'VALIDATION_FAILED',
			message: EMAIL_ERROR,
			fields: {
				contact: EMAIL_ERROR,
				topic: 'Choose a topic.',
				message: 'Write something first.'
			}
		});
	});

	it.each(['not json', 'null', '[]', '"text"'])(
		'refuses the body %s',
		async (json) => {
			const { response, send } = await submit(createRequest(json));

			expect(response.status).toBe(400);
			expectNothingSent(send);
		}
	);

	it('accepts a message of exactly 4000 characters', async () => {
		const { response } = await submit(
			createRequest({ ...EMAIL_QUESTION, message: 'é'.repeat(4000) })
		);

		expect(response.status).toBe(200);
	});
});

describe('request checks', () => {
	it.each([
		['a missing origin', { Origin: '' }, 403, 'FORBIDDEN'],
		[
			'another origin',
			{ Origin: 'https://riftsmp.ca.evil.example' },
			403,
			'FORBIDDEN'
		],
		[
			'another content type',
			{ 'Content-Type': 'text/plain' },
			415,
			'UNSUPPORTED_MEDIA_TYPE'
		]
	])('refuses %s', async (_, headers, status, code) => {
		const { response, body, send } = await submit(
			createRequest(EMAIL_QUESTION, { headers })
		);

		expect(response.status).toBe(status);
		expect(body.error.code).toBe(code);
		expectNothingSent(send);
	});

	it.each(['/', '/api/contact-other', '/api/contact/'])(
		'answers 404 at %s',
		async (path) => {
			const { response } = await submit(
				new Request(`https://riftsmp.ca${path}`, { method: 'POST' })
			);

			expect(response.status).toBe(404);
		}
	);

	it('answers 405 to other methods', async () => {
		const { response } = await submit(
			new Request('https://riftsmp.ca/api/contact')
		);

		expect(response.status).toBe(405);
		expect(response.headers.get('Allow')).toBe('POST');
	});

	it.each([
		['declared', { 'Content-Length': '40000' }],
		['streamed without a length', undefined]
	])('refuses a body over 32 KB when it is %s', async (_, headers) => {
		const bytes = new TextEncoder().encode(
			JSON.stringify({ ...EMAIL_QUESTION, padding: 'a'.repeat(33_000) })
		);
		const body = headers ? bytes : new Blob([bytes]).stream();
		const request = new Request(createRequest('', { headers }), { body });

		const { response, send } = await submit(request);

		expect(response.status).toBe(413);
		expectNothingSent(send);
	});

	it('refuses too many requests, counted by IP address', async () => {
		const limit = vi.fn(async () => ({ success: false }));

		const { response, body, send } = await submit(
			createRequest(EMAIL_QUESTION),
			{ CONTACT_LIMITER: { limit } }
		);

		expect(limit).toHaveBeenCalledWith({ key: VISITOR_IP });
		expect(response.status).toBe(429);
		expect(body.error).toEqual({
			code: 'RATE_LIMITED',
			message: RETRY_MESSAGE
		});
		expectNothingSent(send);
	});
});

describe('Turnstile', () => {
	it('asks Cloudflare about the token', async () => {
		await submit(createRequest(EMAIL_QUESTION));

		const [url, request] = siteverify.mock.calls[0]!;
		expect(url).toBe(
			'https://challenges.cloudflare.com/turnstile/v0/siteverify'
		);
		expect(JSON.parse(request?.body as string)).toEqual({
			secret: 'turnstile-secret',
			response: TOKEN,
			remoteip: VISITOR_IP
		});
	});

	it.each<[string, typeof fetch]>([
		['fails', respondWithJson({ success: false })],
		[
			'is expired or reused',
			respondWithJson({
				success: false,
				'error-codes': ['timeout-or-duplicate']
			})
		],
		[
			'is truthy but not true',
			respondWithJson({ ...PASSED_CHECK, success: 'yes' })
		],
		[
			'has the wrong hostname',
			respondWithJson({ ...PASSED_CHECK, hostname: 'evil.example' })
		],
		[
			'has the wrong action',
			respondWithJson({ ...PASSED_CHECK, action: 'login' })
		],
		[
			'has no action',
			respondWithJson({ ...PASSED_CHECK, action: undefined })
		],
		['returns nonsense', async () => new Response('Oops', { status: 500 })],
		[
			"can't be reached",
			async () => Promise.reject(new TypeError('Network'))
		],
		[
			'never answers',
			(_, request) =>
				new Promise((_resolve, reject) => {
					request?.signal?.addEventListener('abort', () => {
						reject(new DOMException('Aborted', 'AbortError'));
					});
				})
		]
	])('sends nothing when the check %s', async (_, respond) => {
		siteverify.mockImplementation(respond);

		const { response, body, send } = await submit(
			createRequest(EMAIL_QUESTION)
		);

		expect(response.status).toBe(403);
		expect(body.error).toEqual({
			code: 'CAPTCHA_FAILED',
			message: CAPTCHA_MESSAGE
		});
		expectNothingSent(send);
	});

	it.each([undefined, '', 5, 'a'.repeat(2049)])(
		'refuses a malformed token without asking',
		async (turnstileToken) => {
			const { body, send } = await submit(
				createRequest({ ...EMAIL_QUESTION, turnstileToken })
			);

			expect(body.error.code).toBe('CAPTCHA_FAILED');
			expect(siteverify).not.toHaveBeenCalled();
			expectNothingSent(send);
		}
	);
});

describe('failures', () => {
	it('sends nothing else when the main email fails', async () => {
		const { env, send } = createFakeEnv();
		send.mockRejectedValue(new Error('Failed'));

		const { response, body } = await submit(createRequest(EMAIL_QUESTION), {
			EMAIL: env.EMAIL
		});

		expect(response.status).toBe(502);
		expect(body.error).toEqual({
			code: 'SEND_FAILED',
			message: RETRY_MESSAGE
		});
		expect(send).toHaveBeenCalledOnce();
		expect(discord).not.toHaveBeenCalled();
	});

	it.each(['SUPPORT_INBOX', 'TURNSTILE_SECRET_KEY'])(
		'logs the name of a missing %s and hides it from the visitor',
		async (name) => {
			const { response, body, send } = await submit(
				createRequest(EMAIL_QUESTION),
				{ [name]: undefined }
			);

			expect(response.status).toBe(500);
			expect(body.error).toEqual({
				code: 'INTERNAL',
				message: RETRY_MESSAGE
			});
			expect(JSON.stringify(loggedErrors.mock.calls)).toContain(name);
			expectNothingSent(send);
		}
	);

	it('hides unexpected errors from the visitor', async () => {
		const { response, body } = await submit(createRequest(EMAIL_QUESTION), {
			CONTACT_LIMITER: {
				limit: () => Promise.reject(new Error('Private detail'))
			}
		});

		expect(response.status).toBe(500);
		expect(body.error).toEqual({
			code: 'INTERNAL',
			message: RETRY_MESSAGE
		});
	});
});

it('keeps personal information out of Discord, the logs, and the copy', async () => {
	const privateError = new Error(`${VISITOR} ${VISITOR_IP} failed`);
	discord.mockRejectedValue(privateError);
	const { env, send } = createFakeEnv();
	send.mockResolvedValueOnce({ messageId: 'sent' }).mockRejectedValue(
		privateError
	);

	await submit(createRequest(EMAIL_QUESTION), { EMAIL: env.EMAIL });
	siteverify.mockRejectedValue(privateError);
	await submit(createRequest(DISCORD_QUESTION));

	expect(loggedErrors).toHaveBeenCalled();
	const logsAndPosts = JSON.stringify([
		loggedErrors.mock.calls,
		getDiscordPosts()
	]);
	for (const secret of [
		VISITOR,
		'sam.visitor',
		VISITOR_IP,
		TOKEN,
		SUPPORT_INBOX,
		ADMIN_EMAIL,
		WEBHOOK_URL,
		'how do I join'
	]) {
		expect(logsAndPosts).not.toContain(secret);
	}
	expect(JSON.stringify(send.mock.calls[1])).not.toContain('sam.visitor');
});
