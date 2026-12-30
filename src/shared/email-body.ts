const STYLES = {
	body: 'max-width:600px;font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#272727',
	callout:
		'margin:0 0 16px;padding:10px 14px;border-left:4px solid #7f00ff;background-color:#f4ecff',
	details:
		'margin:0 0 16px;border-collapse:collapse;font-size:15px;line-height:1.5',
	label: 'padding:2px 16px 2px 0;font-weight:bold;text-align:left;vertical-align:top',
	value: 'padding:2px 0;vertical-align:top',
	message: 'padding-top:16px;border-top:1px solid #dcdcdc'
};

const HTML_ESCAPES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};

export interface EmailContent {
	/** What the reader should do, shown first. */
	callout?: string;
	details?: [label: string, value: string][];
	message: string;
}

/** Builds an email's plain text and styled versions. Escapes everything. */
export function buildEmailBody({
	callout,
	details = [],
	message
}: EmailContent): { text: string; html: string } {
	const detailLines = details.map(([label, value]) => `${label}: ${value}`);
	const detailRows = details.map(
		([label, value]) =>
			`<tr><th style="${STYLES.label}">${toHtml(label)}</th><td style="${STYLES.value}">${toHtml(value)}</td></tr>`
	);

	return {
		text: [callout, detailLines.join('\n'), message]
			.filter(Boolean)
			.join('\n\n'),
		html: [
			`<div style="${STYLES.body}">`,
			callout &&
				`<p style="${STYLES.callout}"><strong>${toHtml(callout)}</strong></p>`,
			detailRows.length > 0 &&
				`<table style="${STYLES.details}">${detailRows.join('')}</table>`,
			`<div style="${STYLES.message}">${toHtml(message)}</div>`,
			'</div>'
		]
			.filter(Boolean)
			.join('\n')
	};
}

function toHtml(text: string): string {
	return text
		.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? '')
		.replaceAll('\n', '<br>');
}
