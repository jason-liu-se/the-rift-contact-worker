export type BodyResult =
	{ status: 'read'; body: Record<string, unknown> } | { status: 'too-large' };

/**
 * Reads a JSON object, counting the bytes that arrive because `Content-Length`
 * can be missing or wrong. Anything else that isn't an object reads as empty.
 */
export async function readJsonObject(
	request: Request,
	maxBytes: number
): Promise<BodyResult> {
	if (Number(request.headers.get('Content-Length')) > maxBytes) {
		return { status: 'too-large' };
	}

	const decoder = new TextDecoder();
	let json = '';
	let bytesRead = 0;
	for await (const chunk of request.body ?? []) {
		bytesRead += chunk.byteLength;
		if (bytesRead > maxBytes) {
			return { status: 'too-large' };
		}
		json += decoder.decode(chunk, { stream: true });
	}
	return { status: 'read', body: parseObject(json + decoder.decode()) };
}

function parseObject(json: string): Record<string, unknown> {
	try {
		const parsed: unknown = JSON.parse(json);
		return typeof parsed === 'object' && parsed !== null
			? { ...parsed }
			: {};
	} catch {
		return {};
	}
}
