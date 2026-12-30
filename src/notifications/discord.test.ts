import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { postToDiscord } from './discord.ts';

const discordFetch = vi.fn<typeof fetch>();
const BUDGET_MS = 8_000;

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('fetch', discordFetch);
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

function respondWith(status: number, headers?: Record<string, string>) {
	return async () => new Response(null, { status, headers });
}

async function post(): Promise<number> {
	const startedAt = Date.now();
	const posting = postToDiscord(
		'https://discord.example.com',
		{ title: 'Hi', color: 0, sentAt: new Date() },
		BUDGET_MS
	);
	await vi.runAllTimersAsync();
	await posting;
	return Date.now() - startedAt;
}

it.each([
	['a rate limit', respondWith(429, { 'Retry-After': '2' })],
	['a server error', respondWith(503)],
	['a network error', async () => Promise.reject(new TypeError('Network'))]
])('retries after %s', async (_, failOnce) => {
	discordFetch
		.mockImplementationOnce(failOnce)
		.mockImplementation(respondWith(204));

	await post();

	expect(discordFetch).toHaveBeenCalledTimes(2);
});

it('waits as long as Discord asks', async () => {
	discordFetch
		.mockImplementationOnce(respondWith(429, { 'Retry-After': '2' }))
		.mockImplementation(respondWith(204));

	expect(await post()).toBeGreaterThanOrEqual(2_000);
});

it('gives up when Discord asks for more time than is left', async () => {
	discordFetch.mockImplementation(respondWith(429, { 'Retry-After': '60' }));

	await post();

	expect(discordFetch).toHaveBeenCalledOnce();
});

it("doesn't retry a request Discord refuses", async () => {
	discordFetch.mockImplementation(respondWith(400));

	await post();

	expect(discordFetch).toHaveBeenCalledOnce();
});

it('stops after three tries', async () => {
	discordFetch.mockImplementation(respondWith(500));

	await post();

	expect(discordFetch).toHaveBeenCalledTimes(3);
});

it('times out each try and stays within its total time', async () => {
	discordFetch.mockImplementation(
		(_, request) =>
			new Promise((_resolve, reject) => {
				request?.signal?.addEventListener('abort', () => {
					reject(new DOMException('Aborted', 'AbortError'));
				});
			})
	);

	const elapsedMs = await post();

	expect(discordFetch.mock.calls.length).toBeGreaterThan(1);
	expect(elapsedMs).toBeLessThanOrEqual(BUDGET_MS);
});
