import PostalMime from 'postal-mime';

import {
	FORM_ADDRESS,
	FORM_SENDER_NAME,
	MAX_COPY_CHARACTERS,
	SUPPORT_ADDRESS
} from './config.ts';
import { htmlToText } from './html-to-text.ts';
import { getErrorCode, logFailure } from './logging.ts';

const NO_TEXT_NOTICE = 'This email has no text. Open it in the support inbox.';
const TOO_BIG_NOTICE =
	'This email is too big to copy here. Read it in the support inbox.';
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

function buildAdminCopy(
	adminEmail: string,
	subject: string,
	text: string
): EmailMessageBuilder {
	return {
		to: adminEmail,
		from: { name: FORM_SENDER_NAME, email: FORM_ADDRESS },
		replyTo: SUPPORT_ADDRESS,
		subject: `[Copy] ${subject}`,
		text: `Answer this from the support inbox, not here.\n\n${text}`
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
		const plainText =
			text?.replaceAll('\r\n', '\n').trim() ||
			// One extra, so that cutOff can tell there was more.
			htmlToText(html ?? '', MAX_COPY_CHARACTERS + 1);
		return plainText ? cutOff(plainText) : NO_TEXT_NOTICE;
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
