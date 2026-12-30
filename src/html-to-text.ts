const HIDDEN_ELEMENTS = new Set(['head', 'script', 'style', 'title']);
const LINE_BREAKING_ELEMENTS = new Set([
	'blockquote',
	'br',
	'div',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'hr',
	'li',
	'p',
	'table',
	'tr'
]);
const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	apos: "'",
	gt: '>',
	lt: '<',
	nbsp: ' ',
	quot: '"'
};

/**
 * Turns HTML into simple plain text, stopping once it has about `maxCharacters`.
 * Scans once instead of using tag-matching regular expressions, which hostile
 * HTML can make slow enough to run out of CPU.
 */
export function htmlToText(html: string, maxCharacters: number): string {
	const lowercaseHtml = html.toLowerCase();
	let text = '';
	let position = 0;

	while (position < html.length && text.length < maxCharacters) {
		const tagStart = html.indexOf('<', position);
		if (tagStart === -1) {
			text += collapseWhitespace(html.slice(position));
			break;
		}
		text += collapseWhitespace(html.slice(position, tagStart));

		const isComment = html.startsWith('<!--', tagStart);
		const tagEnd = html.indexOf(isComment ? '-->' : '>', tagStart);
		if (tagEnd === -1) {
			break;
		}
		position = tagEnd + (isComment ? 3 : 1);

		const tagName = /^<\/?([a-z][a-z0-9]*)/.exec(
			lowercaseHtml.slice(tagStart, tagStart + 20)
		)?.[1];
		if (!tagName) {
			continue;
		}
		if (LINE_BREAKING_ELEMENTS.has(tagName)) {
			text += '\n';
		}
		if (HIDDEN_ELEMENTS.has(tagName) && html[tagStart + 1] !== '/') {
			const closingTag = lowercaseHtml.indexOf(`</${tagName}`, position);
			position = closingTag === -1 ? html.length : closingTag;
		}
	}

	return decodeEntities(text)
		.split('\n')
		.map((line) => line.trim())
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

function collapseWhitespace(text: string): string {
	return text.replace(/\s+/g, ' ');
}

function decodeEntities(text: string): string {
	return text.replace(
		/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,6}));/gi,
		(entity, decimal?: string, hex?: string, name?: string) => {
			if (name) {
				return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
			}
			const codePoint = decimal
				? Number.parseInt(decimal, 10)
				: Number.parseInt(hex ?? '', 16);
			return codePoint > 0 && codePoint <= 0x10ffff
				? String.fromCodePoint(codePoint)
				: entity;
		}
	);
}
