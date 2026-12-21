import { describe, expect, it } from 'vitest';
import { computeSheetLayout } from '../core/layout/mindMapLayout';
import { DEFAULT_GLOBAL_SETTINGS } from '../core/linkDisplay';
import { BUILTIN_THEMES } from '../core/themes';
import { addChildTopic, createBlankWorkbook, getActiveSheet } from '../core/treeOps';
import type { GlobalSettings, LinkAttachment } from '../core/types';
import { generateSvgString } from '../io/exportSvg';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const marker = '#fff" data-unexpected="marker';
const externalPaint = 'url(https://example.invalid/paint)';

function fixture() {
  const wb = createBlankWorkbook('Export');
  const sheet = getActiveSheet(wb);
  const root = sheet.topics[sheet.rootTopicId];
  const child = sheet.topics[addChildTopic(sheet, root.id, { title: '資料' })!];
  const theme = structuredClone(BUILTIN_THEMES[0]);
  const settings: GlobalSettings = { ...DEFAULT_GLOBAL_SETTINGS };
  const layout = () => computeSheetLayout(sheet, {}, wb.linkSettings, settings);
  const render = (input = layout()) => generateSvgString(sheet, input, theme, wb.linkSettings, settings);
  return { wb, sheet, root, child, theme, settings, layout, render };
}

describe('SVG export values', () => {
  it.each(['normal', 'hand-drawn', 'tree-table'])('constrains theme and node paints in %s', (mode) => {
    const { sheet, root, child, theme, render } = fixture();
    sheet.handDrawn = mode === 'hand-drawn';
    if (mode === 'tree-table') sheet.structure = 'tree-table';
    root.style = { bgColor: marker, borderColor: externalPaint, textColor: marker };
    Object.assign(theme, {
      canvasBg: externalPaint, branchColors: [marker], nodeBg: marker, nodeText: marker,
      nodeBorder: marker, rootText: marker, rootBg: marker, rootBorder: marker,
    });
    const svg = render();
    expect(svg).toContain(`data-topic-id="${child.id}"`);
    expect(svg).toContain('flood-color="#0f172a"');
    expect(svg).not.toMatch(/data-unexpected|example\.invalid|marker/);
  });

  it.each([true, false])('protects boundary, summary, ink and relationship paints (border %s)', (showBorder) => {
    const { sheet, root, child, render } = fixture();
    sheet.boundaries = [{
      id: 'b"&', topicId: root.id, title: 'B & B', strokeColor: marker, fillColor: externalPaint,
    }];
    sheet.summaries = [{ id: 's', parentTopicId: root.id, range: [0, 0], title: '<S>', color: marker }];
    sheet.relationships = [{
      id: 'r', sourceTopicId: root.id, targetTopicId: child.id, title: 'A→B',
      color: marker, showBorder, arrowMode: 'both',
    }];
    sheet.strokes = (['rect', 'circle', 'line'] as const).map((tool) => ({
      id: tool, tool, color: externalPaint, width: 2, opacity: 1, fillOpacity: 0.3,
      points: [{ x: 1, y: 2 }, { x: 32, y: 48 }], createdAt: 1, dashed: true, arrowMode: 'both',
    }));
    const svg = render();
    expect(svg).toContain('data-boundary-id="b&quot;&amp;"');
    expect(svg).toContain('B &amp; B');
    expect(svg).toContain('&lt;S&gt;');
    expect(svg).toContain('A→B');
    expect(svg.match(/<polygon /g)).toHaveLength(2);
    expect(svg.match(/data-stroke-id=/g)).toHaveLength(3);
    expect(svg).not.toMatch(/data-unexpected|example\.invalid|marker/);
  });

  it('quotes path data and preserves XML text, valid styles, emoji and multilingual families', () => {
    const { child, settings, layout, render } = fixture();
    child.title = '語&<字>🎨\u0001';
    child.style = { bgColor: '#abc8', textColor: 'rgb(30 40 50 / 80%)', borderColor: 'rgba(1, 2, 3, .4)', italic: true };
    settings.fontPreference = 'system:思源黑體 & 日本語';
    const input = layout();
    input.edges[0].path = 'M 0 0" data-unexpected="marker';
    const svg = render(input);
    expect(svg).toContain('M 0 0&quot; data-unexpected=&quot;marker');
    expect(svg).not.toContain('" data-unexpected="');
    expect(svg).toContain('語&amp;&lt;字&gt;🎨\uFFFD');
    expect(svg).toContain('font-family: &apos;思源黑體 &amp; 日本語&apos;');
    expect(svg).toContain('fill="#abc8" stroke="rgba(1, 2, 3, .4)"');
    expect(svg).toContain('fill="rgb(30 40 50 / 80%)"');
    expect(svg).toContain('font-style="italic"');
  });
});

describe('SVG image sources', () => {
  it.each([
    'data:image/svg+xml;base64,PHN2Zy8+', 'data:text/html;base64,YWJj', 'data:image/png;base64,',
    'data:image/png;base64,PHN2Zy8+', 'data:image/png;base64,iVBORw0KGgo===',
    'data:image/png;base64,iVBORw0KGgp=', 'data:image/png;base64,iVBO!w0KGgo=',
    'data:image/png,abc', png + '" data-unexpected="x', 'file:///image.png', 'javascript:void(0)',
    '//example.invalid/image.png', 'https://', 'https:///image.png', 'https://user@example.invalid/image',
    'https://example.invalid/image" data-unexpected="x', 'http://example.invalid/\nimage',
  ])('omits an invalid attachment and keeps its title (%#)', (dataUrl) => {
    const { child, render } = fixture();
    child.image = { dataUrl };
    const svg = render();
    expect(svg).not.toContain('<image');
    expect(svg).toContain('資料');
  });

  it.each([
    [png, png],
    ['data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
     'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='],
    ['https://example.invalid/i?a=1&b=2', 'https://example.invalid/i?a=1&amp;b=2'],
    ["http://example.invalid/a'b", 'http://example.invalid/a&apos;b'],
  ])('retains a permitted image and quotes the URL once (%#)', (dataUrl, expected) => {
    const { child, render } = fixture();
    child.image = { dataUrl };
    expect(render()).toContain(`<image href="${expected}"`);
  });

  // The exporter inspects file signatures only. These fixtures model the ftyp box.
  it.each([
    ['avif', 'mif1miaf', true],
    ['avis', 'msf1miaf', true],
    ['mif1', 'miafavif', true],
    ['msf1', 'avis', true],
    ['mif1', 'miafheic', false],
    ['mif1', 'xavifxxx', false],
  ] as const)('checks AVIF brands in %s / %s', (major, compatible, allowed) => {
    const { child, render } = fixture();
    const box = `\0\0\0${String.fromCharCode(16 + compatible.length)}ftyp${major}\0\0\0\0${compatible}`;
    const dataUrl = 'data:image/avif;base64,' + btoa(box);
    child.image = { dataUrl };
    expect(render().includes(`<image href="${dataUrl}"`)).toBe(allowed);
  });

  it.each([
    '\0\0\0\x10ftypmif1avif', // version bytes
    '\0\0\0\x10ftypmif1\0\0\0\0avis', // outside the declared box
    '\0\0\0\x18ftypavif\0\0\0\0', // truncated box
    '\0\0\0\x11ftypavif\0\0\0\0x', // unaligned size
  ])('ignores invalid AVIF headers (%#)', (header) => {
    const { child, render } = fixture();
    child.image = { dataUrl: 'data:image/avif;base64,' + btoa(header) };
    expect(render()).not.toContain('<image');
  });

  it.each([768, 772])('bounds AVIF inspection for a %i-byte file type box', (size) => {
    const { child, render } = fixture();
    const sizeBytes = new Uint8Array(4);
    new DataView(sizeBytes.buffer).setUint32(0, size);
    const brands = 'miaf'.repeat((size - 20) / 4) + 'avif';
    const box = String.fromCharCode(...sizeBytes) + 'ftypmif1\0\0\0\0' + brands;
    expect(box.length).toBe(size);
    const dataUrl = 'data:image/avif;base64,' + btoa(box);
    child.image = { dataUrl };
    expect(render().includes(`<image href="${dataUrl}"`)).toBe(size === 768);
  });

  const link: LinkAttachment = { url: 'https://example.invalid/', mediaType: 'webpage', status: 'ready' };
  it.each(['xs', 'md'] as const)('checks both thumbnail and favicon in %s cards', (size) => {
    const { wb, child, theme, render } = fixture();
    wb.linkSettings.thumbnailSize = size;
    theme.nodeSubText = marker;
    child.link = { ...link, siteName: 'A&B', displayModeOverride: 'both', thumbnailDataUrl: png };
    const svg = render();
    expect(svg).toContain(`<image href="${png}"`);
    expect(svg).toContain('A&amp;B');
    expect(svg).not.toContain('marker');
    child.link.thumbnailDataUrl = marker;
    child.link.faviconDataUrl = marker;
    expect(render()).not.toContain('<image');
    child.link.faviconDataUrl = png;
    expect(render()).toContain(`<image href="${png}"`);
  });

  it('checks the tweet avatar and media independently', () => {
    const { child, render } = fixture();
    const media = { type: 'photo' as const, url: link.url, dataUrl: png };
    const tweet = {
      tweetId: '1', text: 'Test', authorName: 'A&B', authorHandle: 'test', avatarDataUrl: png, media: [media],
    };
    child.link = { ...link, mediaType: 'tweet', tweet, displayModeOverride: 'both' };
    expect(render().match(/<image /g)).toHaveLength(2);
    tweet.avatarDataUrl = marker;
    expect(render().match(/<image /g)).toHaveLength(1);
    media.dataUrl = marker;
    const svg = render();
    expect(svg).not.toContain('<image');
    expect(svg).toContain('A&amp;B');
  });
});
