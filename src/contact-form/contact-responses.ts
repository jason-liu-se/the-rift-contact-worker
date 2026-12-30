import { SUPPORT_ADDRESS } from '../config.ts';
import type { FieldErrors } from './contact-form.ts';

const TRY_AGAIN_MESSAGE = `That didn't go through. Try again in a minute, or email us at ${SUPPORT_ADDRESS}.`;

const ERRORS = {
	CAPTCHA_FAILED: {
		status: 403,
		message: `We couldn't check that you're a person. Try again, or email us at ${SUPPORT_ADDRESS}.`
	},
	FORBIDDEN: { status: 403, message: TRY_AGAIN_MESSAGE },
	NOT_FOUND: { status: 404, message: 'Not found.' },
	METHOD_NOT_ALLOWED: { status: 405, message: 'Use POST.' },
	PAYLOAD_TOO_LARGE: { status: 413, message: TRY_AGAIN_MESSAGE },
	UNSUPPORTED_MEDIA_TYPE: { status: 415, message: 'Send JSON.' },
	RATE_LIMITED: { status: 429, message: TRY_AGAIN_MESSAGE },
	INTERNAL: { status: 500, message: TRY_AGAIN_MESSAGE },
	SEND_FAILED: { status: 502, message: TRY_AGAIN_MESSAGE }
} as const;

export function createSuccessResponse(ref: string): Response {
	return createJsonResponse({ ok: true, ref }, 200);
}

export function createErrorResponse(code: keyof typeof ERRORS): Response {
	const { status, message } = ERRORS[code];
	const response = createJsonResponse({ error: { code, message } }, status);
	if (code === 'METHOD_NOT_ALLOWED') {
		response.headers.set('Allow', 'POST');
	}
	return response;
}

export function createValidationResponse(fields: FieldErrors): Response {
	const [message] = Object.values(fields);
	return createJsonResponse(
		{ error: { code: 'VALIDATION_FAILED', message, fields } },
		400
	);
}

function createJsonResponse(body: unknown, status: number): Response {
	return Response.json(body, {
		status,
		headers: { 'Cache-Control': 'no-store' }
	});
}
