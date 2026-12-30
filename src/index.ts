import { handleContactRequest } from './contact-form/contact-handler.ts';
import { handleEmail } from './direct-email/email-handler.ts';

export default {
	fetch: handleContactRequest,
	email: handleEmail
} satisfies ExportedHandler<Env>;
