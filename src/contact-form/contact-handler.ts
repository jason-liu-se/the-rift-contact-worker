import { buildFormCopy } from '../notifications/admin-copy.ts';
import {
	CONTACT_PATH,
	FORM_DISCORD_BUDGET_MS,
	MAX_REQUEST_BYTES
} from '../config.ts';
import {
	buildQuestionEmail,
	buildQuestionNotice,
	type Submission
} from './contact-email.ts';
import { validateContactForm } from './contact-form.ts';
import {
	createErrorResponse,
	createSuccessResponse,
	createValidationResponse
} from './contact-responses.ts';
import { postToDiscord } from '../notifications/discord.ts';
import type { EmailEnv } from '../direct-email/email-handler.ts';
import { getErrorCode, logFailure } from '../shared/logging.ts';
import { readJsonObject } from './request-body.ts';
import { isTokenValid } from './turnstile.ts';

// 32 characters, so a random byte maps to them evenly. No 0, 1, I, or O.
const REF_CHARACTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const REF_LENGTH = 4;

export interface ContactEnv extends EmailEnv {
	TURNSTILE_SECRET_KEY?: string;
	CONTACT_LIMITER: RateLimit;
	/** Comma-separated. */
	ALLOWED_ORIGINS: string;
	/** Comma-separated. */
	TURNSTILE_HOSTNAMES: string;
	TURNSTILE_ACTION: string;
}

/** Answers `POST /api/contact`, the website's contact form. */
export async function handleContactRequest(
	request: Request,
	env: ContactEnv,
	ctx: Pick<ExecutionContext, 'waitUntil'>
): Promise<Response> {
	try {
		return (
			findRequestProblem(request, env) ??
			(await handleSubmission(request, env, ctx))
		);
	} catch (error) {
		logFailure('request', getErrorCode(error));
		return createErrorResponse('INTERNAL');
	}
}

function findRequestProblem(
	request: Request,
	env: ContactEnv
): Response | undefined {
	if (new URL(request.url).pathname !== CONTACT_PATH) {
		return createErrorResponse('NOT_FOUND');
	}
	if (request.method !== 'POST') {
		return createErrorResponse('METHOD_NOT_ALLOWED');
	}
	const [mediaType] = (request.headers.get('Content-Type') ?? '').split(';');
	if (mediaType?.trim().toLowerCase() !== 'application/json') {
		return createErrorResponse('UNSUPPORTED_MEDIA_TYPE');
	}
	const origin = request.headers.get('Origin');
	if (!origin || !splitList(env.ALLOWED_ORIGINS).includes(origin)) {
		return createErrorResponse('FORBIDDEN');
	}
	return undefined;
}

async function handleSubmission(
	request: Request,
	env: ContactEnv,
	ctx: Pick<ExecutionContext, 'waitUntil'>
): Promise<Response> {
	const bodyResult = await readJsonObject(request, MAX_REQUEST_BYTES);
	if (bodyResult.status === 'too-large') {
		return createErrorResponse('PAYLOAD_TOO_LARGE');
	}

	const visitorIp = request.headers.get('CF-Connecting-IP') ?? undefined;
	const { success: isWithinLimit } = await env.CONTACT_LIMITER.limit({
		key: visitorIp ?? 'unknown'
	});
	if (!isWithinLimit) {
		return createErrorResponse('RATE_LIMITED');
	}

	const form = validateContactForm(bodyResult.body);
	if (form.status === 'invalid') {
		return createValidationResponse(form.fieldErrors);
	}

	const { SUPPORT_INBOX: supportInbox, TURNSTILE_SECRET_KEY: secretKey } =
		env;
	if (!supportInbox || !secretKey) {
		logFailure(
			'config',
			supportInbox ? 'TURNSTILE_SECRET_KEY' : 'SUPPORT_INBOX'
		);
		return createErrorResponse('INTERNAL');
	}
	const isPerson = await isTokenValid(
		bodyResult.body['turnstileToken'],
		visitorIp,
		{
			secretKey,
			hostnames: splitList(env.TURNSTILE_HOSTNAMES),
			action: env.TURNSTILE_ACTION
		}
	);
	if (!isPerson) {
		return createErrorResponse('CAPTCHA_FAILED');
	}

	const submission: Submission = {
		question: form.question,
		ref: createRef(),
		sentAt: new Date()
	};
	try {
		await env.EMAIL.send(buildQuestionEmail(supportInbox, submission));
	} catch (error) {
		logFailure('send', getErrorCode(error), submission.ref);
		return createErrorResponse('SEND_FAILED');
	}

	ctx.waitUntil(
		postToDiscord(
			env.DISCORD_WEBHOOK_URL,
			buildQuestionNotice(submission),
			FORM_DISCORD_BUDGET_MS,
			submission.ref
		)
	);
	ctx.waitUntil(sendCopy(env, submission));
	return createSuccessResponse(submission.ref);
}

async function sendCopy(
	env: ContactEnv,
	{ question, ref }: Submission
): Promise<void> {
	if (!env.ADMIN_COPY_EMAIL) {
		return;
	}
	try {
		await env.EMAIL.send(
			buildFormCopy(
				env.ADMIN_COPY_EMAIL,
				question.topic,
				ref,
				question.message
			)
		);
	} catch (error) {
		logFailure('copy', getErrorCode(error), ref);
	}
}

function createRef(): string {
	const randomBytes = crypto.getRandomValues(new Uint8Array(REF_LENGTH));
	return Array.from(
		randomBytes,
		(byte) => REF_CHARACTERS[byte % REF_CHARACTERS.length]
	).join('');
}

function splitList(commaSeparated: string): string[] {
	return commaSeparated.split(',').map((entry) => entry.trim());
}
