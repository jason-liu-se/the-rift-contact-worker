import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	ADMIN_EMAIL,
	createFakeEmail,
	createFakeEnv,
	SUPPORT_INBOX,
	VISITOR,
	WEBHOOK_URL
} from '../../test/fake-email.ts';
import { MAX_PARSED_EMAIL_BYTES } from '../config.ts';
import { handleEmail } from './email-handler.ts';

const discordFetch = vi.fn<typeof fetch>();
const loggedErrors = vi.spyOn(console, 'error');

beforeEach(() => {
	vi.useFakeTimers({ now: new Date('2026-12-30T01:02:03Z') });
	vi.stubGlobal('fetch', discordFetch);
	discordFetch.mockImplementation(
		async () => new Response(null, { status: 204 })
	);
	loggedErrors.mockImplementation(() => undefined);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

/** Runs the handler to the end, skipping its waits. */
async function runHandler(
	...[email, env]: Parameters<typeof handleEmail>
): Promise<void> {
	const outcome = handleEmail(email, env).then(
		() => undefined,
		(error: unknown) => ({ error })
	);
	await vi.runAllTimersAsync();
	const failure = await outcome;
	if (failure) {
		throw failure.error;
	}
}

function getOnlyCopy(send: ReturnType<typeof createFakeEnv>['send']) {
	expect(send).toHaveBeenCalledOnce();
	return send.mock.calls[0]![0];
}

describe('delivery', () => {
	it('forwards once, posts to Discord once, and sends one copy', async () => {
		const email = createFakeEmail();
		const { env, send } = createFakeEnv();

		await runHandler(email, env);

		expect(email.forward.mock.calls).toEqual([[SUPPORT_INBOX]]);
		expect(discordFetch).toHaveBeenCalledOnce();
		const [url, request] = discordFetch.mock.calls[0]!;
		expect(url).toBe(WEBHOOK_URL);
		expect(JSON.parse(request?.body as string)).toEqual({
			username: 'Rift Contact',
			embeds: [
				{
					title: 'New email to support@riftsmp.ca',
					color: 0x2f80ed,
					fields: [],
					footer: { text: 'Sent' },
					timestamp: '2026-12-30T01:02:03.000Z'
				}
			],
			allowed_mentions: { parse: [] }
		});
		expect(send.mock.calls).toEqual([
			[
				{
					to: ADMIN_EMAIL,
					from: {
						name: 'The Rift support copy',
						email: 'form@riftsmp.ca'
					},
					replyTo: 'support@riftsmp.ca',
					subject: '[Copy] New email to support@riftsmp.ca',
					text: 'Answer this from the support inbox, not here.\n\nHi, how do I join?',
					html: expect.stringContaining('Hi, how do I join?')
				}
			]
		]);
	});

	it('accepts the support address in any letter case', async () => {
		const email = createFakeEmail({ to: 'Support@RiftSMP.ca' });

		await runHandler(email, createFakeEnv().env);

		expect(email.forward).toHaveBeenCalledOnce();
	});

	it('rejects mail for any other address without sending anything', async () => {
		const email = createFakeEmail({ to: 'other@riftsmp.ca' });
		const { env, send } = createFakeEnv();

		await runHandler(email, env);

		expect(email.setReject).toHaveBeenCalledOnce();
		expect(email.forward).not.toHaveBeenCalled();
		expect(discordFetch).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});
});

describe('failures', () => {
	it('throws and sends nothing else when the forward fails', async () => {
		const email = createFakeEmail();
		email.forward.mockRejectedValue(new Error(`${SUPPORT_INBOX} refused`));
		const { env, send } = createFakeEnv();

		await expect(runHandler(email, env)).rejects.toThrow('Forward failed');

		expect(email.setReject).not.toHaveBeenCalled();
		expect(discordFetch).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	it('throws when the inbox secret is missing, so the sender retries', async () => {
		const { env } = createFakeEnv({ SUPPORT_INBOX: undefined });

		await expect(runHandler(createFakeEmail(), env)).rejects.toThrow(
			'SUPPORT_INBOX is not set'
		);
	});

	it.each([
		['refuses', async () => new Response(null, { status: 400 })],
		['is down', async () => Promise.reject(new TypeError('Network'))]
	])('still sends the copy when Discord %s', async (_, respond) => {
		discordFetch.mockImplementation(respond);
		const { env, send } = createFakeEnv();

		await runHandler(createFakeEmail(), env);

		expect(send).toHaveBeenCalledOnce();
	});

	it('still sends the copy when the webhook secret is missing', async () => {
		const { env, send } = createFakeEnv({ DISCORD_WEBHOOK_URL: undefined });

		await runHandler(createFakeEmail(), env);

		expect(discordFetch).not.toHaveBeenCalled();
		expect(send).toHaveBeenCalledOnce();
	});

	it('skips only the copy when no admin is set', async () => {
		const email = createFakeEmail();
		const { env, send } = createFakeEnv({ ADMIN_COPY_EMAIL: undefined });

		await runHandler(email, env);

		expect(email.forward).toHaveBeenCalledOnce();
		expect(discordFetch).toHaveBeenCalledOnce();
		expect(send).not.toHaveBeenCalled();
	});

	it("doesn't throw when the copy fails", async () => {
		const { env, send } = createFakeEnv();
		send.mockRejectedValue(new Error('Failed'));

		await expect(
			runHandler(createFakeEmail(), env)
		).resolves.toBeUndefined();
	});

	it('finishes within 10 seconds when Discord and the copy both hang', async () => {
		discordFetch.mockImplementation(
			(_, request) =>
				new Promise((_resolve, reject) => {
					request?.signal?.addEventListener('abort', () => {
						reject(new DOMException('Aborted', 'AbortError'));
					});
				})
		);
		const { env, send } = createFakeEnv();
		send.mockReturnValue(new Promise(() => undefined));
		const startedAt = Date.now();

		await runHandler(createFakeEmail(), env);

		expect(send).toHaveBeenCalledOnce();
		expect(Date.now() - startedAt).toBeLessThanOrEqual(10_000);
	});

	it.each([
		[
			'fails',
			new ReadableStream<Uint8Array>({
				start: (controller) => controller.error(new Error('Broken'))
			})
		],
		['hangs', new ReadableStream<Uint8Array>()]
	])('still forwards when reading the email %s', async (_, raw) => {
		const email = createFakeEmail({ raw });
		const { env, send } = createFakeEnv();

		await runHandler(email, env);

		expect(email.forward).toHaveBeenCalledOnce();
		expect(getOnlyCopy(send).text).toContain("couldn't be copied here");
	});
});

describe('loops', () => {
	it.each([
		["the admin's envelope address", { from: ADMIN_EMAIL }],
		['the shared inbox', { from: SUPPORT_INBOX.toUpperCase() }],
		['the support address', { from: 'support@riftsmp.ca' }],
		['the form address', { from: 'form@riftsmp.ca' }],
		[
			"the admin's From header",
			{ headers: { From: `"Admin, The" <${ADMIN_EMAIL}>` } }
		],
		['an auto-reply', { headers: { 'Auto-Submitted': 'auto-replied' } }]
	])("doesn't copy mail from %s", async (_, options) => {
		const email = createFakeEmail(options);
		const { env, send } = createFakeEnv();

		await runHandler(email, env);

		expect(email.forward).toHaveBeenCalledOnce();
		expect(discordFetch).toHaveBeenCalledOnce();
		expect(send).not.toHaveBeenCalled();
	});

	it.each([
		['marked as not automatic', { headers: { 'Auto-Submitted': 'no' } }],
		['from an address containing ours', { from: `not-${ADMIN_EMAIL}` }]
	])('copies mail %s', async (_, options) => {
		const { env, send } = createFakeEnv();

		await runHandler(createFakeEmail(options), env);

		expect(send).toHaveBeenCalledOnce();
	});
});

describe('copy text', () => {
	const MULTIPART_EMAIL = [
		'Content-Type: multipart/mixed; boundary="part"',
		'',
		'--part',
		'Content-Type: text/plain',
		'',
		'See the picture.',
		'--part',
		'Content-Type: text/plain; name="secret.txt"',
		'Content-Disposition: attachment; filename="secret.txt"',
		'',
		'Attached words',
		'--part--',
		''
	].join('\r\n');

	it.each([
		[
			'says when there is only an HTML version',
			'Content-Type: text/html\r\n\r\n<style>p{}</style><p>Hi &amp; bye</p><p>Sam</p>',
			"This email only has an HTML version, which can't be shown here. Open it in the support inbox."
		],
		['leaves out attachments', MULTIPART_EMAIL, 'See the picture.'],
		[
			'says when there is no text',
			'Content-Type: text/plain\r\n\r\n',
			'This email has no text. Open it in the support inbox.'
		]
	])('%s', async (_, content, expectedText) => {
		const { env, send } = createFakeEnv();

		await runHandler(createFakeEmail({ content }), env);

		expect(getOnlyCopy(send).text).toBe(
			`Answer this from the support inbox, not here.\n\n${expectedText}`
		);
	});

	it('cuts off long emails and says so', async () => {
		const content = `Content-Type: text/plain\r\n\r\n${`${'word '.repeat(15)}\r\n`.repeat(400)}`;
		const { env, send } = createFakeEnv();

		await runHandler(createFakeEmail({ content }), env);

		const { text } = getOnlyCopy(send);
		expect(text).toContain('[Cut off at 20,000 characters.');
		expect(text!.length).toBeLessThan(20_200);
	});

	it("doesn't read an email over the size limit", async () => {
		const email = createFakeEmail({ rawSize: MAX_PARSED_EMAIL_BYTES + 1 });
		const { env, send } = createFakeEnv();

		await runHandler(email, env);

		expect(email.forward).toHaveBeenCalledOnce();
		expect(email.raw.locked).toBe(false);
		expect(getOnlyCopy(send).text).toContain(
			'This email is over 100 KB, which is too big to copy here. Read it in the support inbox.'
		);
	});
});

it('keeps personal information out of Discord and the logs', async () => {
	const privateError = new Error(`${VISITOR} ${SUPPORT_INBOX} failed`);
	discordFetch.mockRejectedValue(privateError);
	const { env, send } = createFakeEnv();
	send.mockRejectedValue(privateError);
	const unforwardable = createFakeEmail();
	unforwardable.forward.mockRejectedValue(privateError);

	await runHandler(createFakeEmail(), env);
	const forwardError = await runHandler(unforwardable, env).catch(String);

	expect(loggedErrors).toHaveBeenCalled();
	const output = JSON.stringify([
		loggedErrors.mock.calls,
		discordFetch.mock.calls.map(([, request]) => request?.body),
		forwardError
	]);
	for (const secret of [
		VISITOR,
		SUPPORT_INBOX,
		ADMIN_EMAIL,
		WEBHOOK_URL,
		'Private subject',
		'how do I join'
	]) {
		expect(output).not.toContain(secret);
	}
});
