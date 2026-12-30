import { handleContactRequest } from './contact-handler.ts';
import { handleEmail } from './email-handler.ts';

export default {
	fetch: handleContactRequest,
	email: handleEmail
} satisfies ExportedHandler<Env>;
