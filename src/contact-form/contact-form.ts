import { MAX_MESSAGE_CHARACTERS } from '../config.ts';

const TOPICS = [
	'Joining',
	'The server',
	'Old worlds and downloads',
	'Photos and credits',
	'Ban appeals',
	'My information',
	'Other'
] as const;

const MAX_EMAIL_CHARACTERS = 254;
// One plain ASCII address: no display name, quotes, spaces, or separators.
const EMAIL_PATTERN =
	/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const DISCORD_USERNAME_PATTERN = /^(?!.*\.\.)[a-z0-9_.]{2,32}$/;
const CONTROL_CHARACTERS_EXCEPT_NEWLINE = /[^\P{Cc}\n]/gu;

export interface ContactQuestion {
	replyBy: 'email' | 'discord';
	/** An email address or Discord username, depending on `replyBy`. */
	contact: string;
	topic: (typeof TOPICS)[number];
	message: string;
}

export type FieldErrors = Partial<Record<keyof ContactQuestion, string>>;

type FieldResult<T> = { value: T } | { error: string };

export type FormResult =
	| { status: 'valid'; question: ContactQuestion }
	| { status: 'invalid'; fieldErrors: FieldErrors };

/** Checks and cleans the submitted fields, ignoring any it doesn't know. */
export function validateContactForm(body: Record<string, unknown>): FormResult {
	const replyBy = validateReplyBy(body['replyBy']);
	const topic = validateTopic(body['topic']);
	const message = validateMessage(body['message']);
	if ('error' in replyBy) {
		return toInvalidResult({ replyBy, topic, message });
	}

	const contact =
		replyBy.value === 'email'
			? validateEmail(body['contact'])
			: validateDiscordUsername(body['contact']);
	if ('error' in contact || 'error' in topic || 'error' in message) {
		return toInvalidResult({ contact, topic, message });
	}
	return {
		status: 'valid',
		question: {
			replyBy: replyBy.value,
			contact: contact.value,
			topic: topic.value,
			message: message.value
		}
	};
}

function toInvalidResult(
	results: Partial<Record<keyof ContactQuestion, FieldResult<unknown>>>
): FormResult {
	const errors = Object.entries(results).flatMap(([field, result]) =>
		'error' in result ? [[field, result.error]] : []
	);
	return { status: 'invalid', fieldErrors: Object.fromEntries(errors) };
}

function validateReplyBy(
	input: unknown
): FieldResult<ContactQuestion['replyBy']> {
	return input === 'email' || input === 'discord'
		? { value: input }
		: { error: 'Choose how we should reply.' };
}

function validateEmail(input: unknown): FieldResult<string> {
	const email = toTrimmedString(input);
	return email.length <= MAX_EMAIL_CHARACTERS && EMAIL_PATTERN.test(email)
		? { value: email }
		: { error: "That email doesn't look quite right." };
}

function validateDiscordUsername(input: unknown): FieldResult<string> {
	const username = toTrimmedString(input).replace(/^@/, '').toLowerCase();
	return DISCORD_USERNAME_PATTERN.test(username)
		? { value: username }
		: { error: "That Discord username doesn't look quite right." };
}

function validateTopic(input: unknown): FieldResult<ContactQuestion['topic']> {
	const topic = TOPICS.find((knownTopic) => knownTopic === input);
	return topic ? { value: topic } : { error: 'Choose a topic.' };
}

function validateMessage(input: unknown): FieldResult<string> {
	const message = toTrimmedString(input)
		.replace(/\r\n?/g, '\n')
		.replace(CONTROL_CHARACTERS_EXCEPT_NEWLINE, '')
		.trim();
	if (!message) {
		return { error: 'Write something first.' };
	}
	return message.length <= MAX_MESSAGE_CHARACTERS
		? { value: message }
		: {
				error: `That's a bit long. Keep it under ${MAX_MESSAGE_CHARACTERS} characters.`
			};
}

function toTrimmedString(input: unknown): string {
	return typeof input === 'string' ? input.trim() : '';
}
