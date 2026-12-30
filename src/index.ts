import { handleEmail } from './email-handler.ts';

export default {
	email: handleEmail
} satisfies ExportedHandler<Env>;
