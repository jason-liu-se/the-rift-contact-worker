import { expect, it } from 'vitest';

import { htmlToText } from './html-to-text.ts';

it.each([
	['Hello<br>there', 'Hello\nthere'],
	['<div>One</div><div>Two</div>', 'One\n\nTwo'],
	['<head><title>Hidden</title></head>Shown', 'Shown'],
	['a<script>if (1 < 2) {}</script>b', 'ab'],
	['a<!-- <b>note</b> -->b', 'ab'],
	[
		'Fish &amp; chips&nbsp;&#33;&#x1F600; &unknown;',
		'Fish & chips !😀 &unknown;'
	],
	['&amp;lt;', '&lt;'],
	['  lots \n of\t space ', 'lots of space'],
	['Unfinished <a href=', 'Unfinished']
])('converts %j', (html, expectedText) => {
	expect(htmlToText(html, 1_000)).toBe(expectedText);
});
