// Будова документа редактора та перетворення «текст поля ↔ документ». Один рядок тексту — один блок.
import { Schema, type Node as PMNode, type Mark } from 'prosemirror-model';
import { parseRich, serializeRich, type Block, type Run, type Align } from './richtext';

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block',
      content: 'text*',
      attrs: { list: { default: '' }, marker: { default: '' }, indent: { default: 0 } },
      parseDOM: [
        { tag: 'li', getAttrs: (el) => {
          const node = el as HTMLElement;
          if (node.dataset.list) return { list: node.dataset.list, marker: node.dataset.marker || '', indent: Number(node.dataset.indent) || 0 };
          const ordered = node.parentElement?.tagName === 'OL';
          let depth = -1;
          for (let p = node.parentElement; p; p = p.parentElement) if (p.tagName === 'OL' || p.tagName === 'UL') depth++;
          return { list: ordered ? 'ordered' : 'bullet', marker: ordered ? '1.' : '-', indent: Math.min(4, Math.max(0, depth)) };
        } },
        { tag: 'p[data-list]', getAttrs: (el) => ({ list: (el as HTMLElement).dataset.list, marker: (el as HTMLElement).dataset.marker || '', indent: Number((el as HTMLElement).dataset.indent) || 0 }) },
        { tag: 'p' },
        { tag: 'div' },
      ],
      toDOM: (n) => (n.attrs.list
        ? ['p', { class: `li ${n.attrs.list}`, 'data-list': n.attrs.list, 'data-marker': n.attrs.marker, 'data-indent': String(n.attrs.indent), style: `--indent:${n.attrs.indent}` }, 0]
        : ['p', 0]),
    },
    heading: {
      group: 'block',
      content: 'text*',
      attrs: { level: { default: 2 } },
      defining: true,
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, attrs: { level: Math.min(3, level) } })),
      // h3–h5: заголовки всередині поля не повинні бути більшими за заголовки сторінки.
      toDOM: (n) => [`h${n.attrs.level + 2}`, { 'data-level': String(n.attrs.level) }, 0],
    },
    image: {
      group: 'block',
      atom: true,
      draggable: true,
      selectable: true,
      attrs: { id: {}, alt: { default: '' }, width: { default: 100 }, align: { default: 'center' } },
      // Із вставленого HTML беруться лише власні зображення (за ідентифікатором вкладення).
      parseDOM: [{ tag: 'img[data-att]', getAttrs: (el) => {
        const node = el as HTMLElement;
        return { id: node.dataset.att, alt: node.getAttribute('alt') || '', width: Number(node.dataset.width) || 100, align: node.dataset.align || 'center' };
      } }],
      toDOM: (n) => ['img', { 'data-att': n.attrs.id, alt: n.attrs.alt, 'data-width': String(n.attrs.width), 'data-align': n.attrs.align }],
    },
    text: {},
  },
  marks: {
    link: {
      attrs: { href: {} },
      inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: (el) => {
        const href = (el as HTMLElement).getAttribute('href') || '';
        return /^(https?:|mailto:|#)[^()\s]*$/.test(href) ? { href } : false;
      } }],
      toDOM: (m) => ['a', { href: m.attrs.href, title: m.attrs.href }, 0],
    },
    bold: {
      parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (el) => (el as HTMLElement).style.fontWeight !== 'normal' && null }, { style: 'font-weight', getAttrs: (v) => /^(bold|[6-9]00)/.test(v as string) && null }],
      toDOM: () => ['strong', 0],
    },
    italic: {
      attrs: { delim: { default: '*' } },
      parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }],
      toDOM: () => ['em', 0],
    },
  },
});

const marksOf = (r: Run): Mark[] => [
  ...(r.link ? [schema.marks.link.create({ href: r.link })] : []),
  ...(r.bold ? [schema.marks.bold.create()] : []),
  ...(r.italic ? [schema.marks.italic.create({ delim: r.italic })] : []),
];
const textNodes = (runs: Run[]) => runs.map((r) => schema.text(r.text, marksOf(r)));

export function toDoc(source: string): PMNode {
  return schema.node('doc', null, parseRich(source).map((b) => {
    if (b.type === 'img') return schema.nodes.image.create({ id: b.id, alt: b.alt, width: b.width, align: b.align });
    if (b.type === 'h') return schema.nodes.heading.create({ level: b.level }, textNodes(b.runs));
    if (b.type === 'li') return schema.nodes.paragraph.create({ list: b.list, marker: b.marker, indent: b.indent }, textNodes(b.runs));
    return schema.nodes.paragraph.create(null, textNodes(b.runs));
  }));
}

function runsOf(node: PMNode): Run[] {
  const out: Run[] = [];
  node.forEach((t) => {
    const run: Run = { text: t.text || '' };
    for (const m of t.marks) {
      if (m.type.name === 'link') run.link = m.attrs.href;
      else if (m.type.name === 'bold') run.bold = true;
      else run.italic = m.attrs.delim;
    }
    out.push(run);
  });
  return out;
}

export function fromDoc(doc: PMNode): string {
  const blocks: Block[] = [];
  doc.forEach((n) => {
    if (n.type.name === 'image') blocks.push({ type: 'img', id: n.attrs.id, alt: n.attrs.alt, width: n.attrs.width, align: n.attrs.align as Align });
    else if (n.type.name === 'heading') blocks.push({ type: 'h', level: n.attrs.level, runs: runsOf(n) });
    else if (n.attrs.list) blocks.push({ type: 'li', list: n.attrs.list, marker: n.attrs.marker || (n.attrs.list === 'ordered' ? '1.' : '-'), indent: n.attrs.indent, runs: runsOf(n) });
    else blocks.push({ type: 'p', runs: runsOf(n) });
  });
  return serializeRich(blocks);
}
