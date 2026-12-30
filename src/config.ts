export const SUPPORT_ADDRESS = 'support@riftsmp.ca';
export const FORM_ADDRESS = 'form@riftsmp.ca';
export const FORM_SENDER_NAME = 'The Rift contact form';
export const COPY_SENDER_NAME = 'The Rift support copy';

/**
 * Emails larger than this aren't parsed. Workers Free allows 10 ms of CPU, and
 * running out can't be caught: the sender would retry an email we've already
 * forwarded. Ordinary emails this size take about 3 ms, but more on a cold start.
 */
export const MAX_PARSED_EMAIL_BYTES = 100_000;
export const MAX_COPY_CHARACTERS = 20_000;

export const RAW_READ_TIMEOUT_MS = 3_000;

/** The sender's server waits for all of this, and retries if it gives up. */
export const AFTER_FORWARD_BUDGET_MS = 10_000;
export const DIRECT_EMAIL_DISCORD_BUDGET_MS = 8_000;

export const CONTACT_PATH = '/api/contact';
export const MAX_REQUEST_BYTES = 32 * 1024;
export const MAX_MESSAGE_CHARACTERS = 4_000;
export const TURNSTILE_TIMEOUT_MS = 5_000;
export const FORM_DISCORD_BUDGET_MS = 20_000;

export const DISCORD_MAX_ATTEMPTS = 3;
export const DISCORD_ATTEMPT_TIMEOUT_MS = 3_000;
export const DISCORD_RETRY_DELAY_MS = 500;
