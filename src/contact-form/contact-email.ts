import type { ContactQuestion } from './contact-form.ts';
import { FORM_ADDRESS, FORM_SENDER_NAME, SUPPORT_ADDRESS } from '../config.ts';
import type { DiscordNotice } from '../notifications/discord.ts';
import { buildEmailBody } from '../shared/email-body.ts';

/** The website's violet. */
const QUESTION_COLOR = 0x7f00ff;

export interface Submission {
	question: ContactQuestion;
	/** Matches a Discord message to its email. Not a secret. */
	ref: string;
	sentAt: Date;
}

/**
 * Builds the support inbox's email. The visitor may see all of it quoted under
 * our reply, so nothing private goes in it.
 */
export function buildQuestionEmail(
	supportInbox: string,
	{ question, ref, sentAt }: Submission
): EmailMessageBuilder {
	const { replyBy, contact, topic, message } = question;
	const isEmailReply = replyBy === 'email';
	const body = buildEmailBody({
		callout: isEmailReply
			? undefined
			: `Friend ${contact} on Discord, then message them there.`,
		details: [
			['Reply to', `${contact} (${isEmailReply ? 'email' : 'Discord'})`],
			['Topic', topic],
			['Sent', formatEasternDate(sentAt)],
			['Reference', ref],
			['Source', 'Contact form on riftsmp.ca']
		],
		message
	});

	return {
		to: supportInbox,
		from: { name: FORM_SENDER_NAME, email: FORM_ADDRESS },
		replyTo: isEmailReply ? contact : SUPPORT_ADDRESS,
		subject: `The Rift: ${topic} (${ref})${isEmailReply ? '' : ', reply on Discord'}`,
		...body
	};
}

export function buildQuestionNotice({
	question,
	ref,
	sentAt
}: Submission): DiscordNotice {
	return {
		title: 'New question',
		color: QUESTION_COLOR,
		fields: [
			['Ref', ref],
			['Topic', question.topic],
			['Reply by', question.replyBy === 'email' ? 'Email' : 'Discord']
		],
		sentAt
	};
}

/** For example `Dec 29, 2026, 8:02 PM EST`. */
function formatEasternDate(date: Date): string {
	return (
		new Intl.DateTimeFormat('en-US', {
			timeZone: 'America/Toronto',
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
			timeZoneName: 'short'
		})
			.format(date)
			// Some versions of the date data put a narrow no-break space before PM.
			.replaceAll('\u202f', ' ')
	);
}
