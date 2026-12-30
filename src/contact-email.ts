import type { ContactQuestion } from './contact-form.ts';
import { FORM_ADDRESS, FORM_SENDER_NAME, SUPPORT_ADDRESS } from './config.ts';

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
	const intro = isEmailReply
		? ''
		: `Friend ${contact} on Discord, then message them there.\n\n`;
	const footer = [
		'--',
		`Reply to: ${contact} (${isEmailReply ? 'email' : 'Discord'})`,
		`Topic: ${topic}`,
		`Sent: ${formatEasternDate(sentAt)}`,
		`Reference: ${ref}`,
		'Sent with the contact form on riftsmp.ca'
	].join('\n');

	return {
		to: supportInbox,
		from: { name: FORM_SENDER_NAME, email: FORM_ADDRESS },
		replyTo: isEmailReply ? contact : SUPPORT_ADDRESS,
		subject: `The Rift: ${topic} (${ref})${isEmailReply ? '' : ', reply on Discord'}`,
		text: `${intro}${message}\n\n${footer}`
	};
}

export function buildQuestionNotice({
	question,
	ref,
	sentAt
}: Submission): string {
	return [
		`New question: ${question.topic}`,
		`Reply by: ${question.replyBy === 'email' ? 'Email' : 'Discord'}`,
		`Sent: <t:${Math.floor(sentAt.getTime() / 1000)}:f>`,
		`Ref: ${ref}`
	].join('\n');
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
