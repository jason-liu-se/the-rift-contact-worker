import PostalMime from 'postal-mime';

import {
	COPY_SENDER_NAME,
	FORM_ADDRESS,
	MAX_COPY_CHARACTERS,
	MAX_PARSED_EMAIL_BYTES,
	SUPPORT_ADDRESS
} from '../config.ts';
import { buildEmailBody } from '../shared/email-body.ts';
import { getErrorCode, logFailure } from '../shared/logging.ts';

const NO_TEXT_NOTICE = 'This email has no text. Open it in the support inbox.';
// HTML isn't converted to text: hostile HTML could use up the CPU limit.
const HTML_ONLY_NOTICE =
	"This email only has an HTML version, which can't be shown here. Open it in the support inbox.";
const TOO_BIG_NOTICE = `This email is over ${MAX_PARSED_EMAIL_BYTES / 1000} KB, which is too big to copy here. Read it in the support inbox.`;
const UNREADABLE_NOTICE =
	"This email couldn't be copied here. Read it in the support inbox.";
const CUT_OFF_NOTICE = `[Cut off at ${MAX_COPY_CHARACTERS.toLocaleString('en')} characters. Read the rest in the support inbox.]`;

export type OriginalEmail =
	| { status: 'read'; content: ArrayBuffer }
	| { status: 'too-big' }
	| { status: 'unreadable' };

/** Builds the admin's copy of an email sent straight to the support address. */
export async function buildDirectEmailCopy(
	adminEmail: string,
	original: OriginalEmail
): Promise<EmailMessageBuilder> {
	return buildAdminCopy(
		adminEmail,
		`New email to ${SUPPORT_ADDRESS}`,
		await getCopyText(original)
	);
}

/** Builds the admin's copy of a form question, without the visitor's contact. */
export function buildFormCopy(
	adminEmail: string,
	topic: string,
	ref: string,
	message: string
): EmailMessageBuilder {
	return buildAdminCopy(adminEmail, `${topic} (${ref})`, message);
}

function buildAdminCopy(
	adminEmail: string,
	subject: string,
	message: string
): EmailMessageBuilder {
	return {
		to: adminEmail,
		from: { name: COPY_SENDER_NAME, email: FORM_ADDRESS },
		replyTo: SUPPORT_ADDRESS,
		subject: `[Copy] ${subject}`,
		...buildEmailBody({
			callout: 'Answer this from the support inbox, not here.',
			message
		})
	};
}

async function getCopyText(original: OriginalEmail): Promise<string> {
	if (original.status === 'too-big') {
		return TOO_BIG_NOTICE;
	}
	if (original.status === 'unreadable') {
		return UNREADABLE_NOTICE;
	}
	try {
		const { text, html } = await PostalMime.parse(original.content);
		const plainText = text?.replaceAll('\r\n', '\n').trim();
		if (plainText) {
			return cutOff(plainText);
		}
		return html?.trim() ? HTML_ONLY_NOTICE : NO_TEXT_NOTICE;
	} catch (error) {
		logFailure('copy', getErrorCode(error));
		return UNREADABLE_NOTICE;
	}
}

function cutOff(text: string): string {
	return text.length > MAX_COPY_CHARACTERS
		? `${text.slice(0, MAX_COPY_CHARACTERS).toWellFormed()}\n\n${CUT_OFF_NOTICE}`
		: text;
}
