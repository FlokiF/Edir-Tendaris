// Редактор довгих текстів: абзаци, заголовки, списки, посилання та зображення між ними.
// Значення поля — звичайний рядок (див. lib/richtext), тому копії, синхронізація та старі записи працюють як раніше.
import React, { useEffect, useRef, useState } from 'react';
import { EditorState, NodeSelection, TextSelection, Plugin, type Command, type Transaction } from 'prosemirror-state';
import { EditorView, type NodeView } from 'prosemirror-view';
import { Slice, type Node as PMNode } from 'prosemirror-model';
import { history, undo, redo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, toggleMark, setBlockType, chainCommands } from 'prosemirror-commands';
import { dropCursor } from 'prosemirror-dropcursor';
import { gapCursor } from 'prosemirror-gapcursor';
import 'prosemirror-view/style/prosemirror.css';
import 'prosemirror-gapcursor/style/gapcursor.css';
import { schema, toDoc, fromDoc } from '../lib/richschema';
import { parseRich, imageIds, type Run } from '../lib/richtext';
import { prepareInline, INLINE_TYPES } from '../lib/image';
import { addAttachment, attachmentUrl, loadAttachment, onChange as onStore, canEdit, get, list, nameOf, KIND_LABEL, type Kind } from '../lib/store';
import { toast, go, hrefFor } from '../ui';
import Select from './Select';

const { paragraph, heading, image } = schema.nodes;
const { bold, italic, link } = schema.marks;
const LINKABLE: Kind[] = ['character', 'state', 'place', 'dynasty', 'religion', 'people', 'event', 'org', 'conflict', 'period', 'record'];

export function openLink(href: string) {
  if (href.startsWith('#')) return go(href.slice(1));
  void navigator.clipboard?.writeText(href).then(() => toast('Адресу посилання скопійовано'), () => toast(href));
}

/* ---------- Списки, заголовки ---------- */
const PLAIN = { list: '', marker: '', indent: 0 };
const splitListItem: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const node = $from.parent;
  if (node.type !== paragraph || !node.attrs.list) return false;
  // Enter на порожньому пункті завершує список.
  if (empty && !node.content.size) { dispatch?.(state.tr.setNodeMarkup($from.before(), null, PLAIN)); return true; }
  if (dispatch) {
    const tr = state.tr.deleteSelection();
    tr.split(tr.selection.from, 1, [{ type: paragraph, attrs: node.attrs }]);
    dispatch(tr.scrollIntoView());
  }
  return true;
};
const unstyle: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset || !$from.depth) return false;
  const node = $from.parent;
  if (node.type === heading) { dispatch?.(state.tr.setNodeMarkup($from.before(), paragraph, PLAIN)); return true; }
  if (!node.attrs.list) return false;
  dispatch?.(state.tr.setNodeMarkup($from.before(), null, node.attrs.indent ? { ...node.attrs, indent: node.attrs.indent - 1 } : PLAIN));
  return true;
};
function eachText(state: EditorState, f: (node: PMNode, pos: number) => void) {
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (node, pos) => { if (node.isTextblock) f(node, pos); });
}
const indent = (step: number): Command => (state, dispatch) => {
  const tr = state.tr;
  eachText(state, (n, pos) => { if (n.attrs.list) tr.setNodeMarkup(pos, null, { ...n.attrs, indent: Math.max(0, Math.min(4, n.attrs.indent + step)) }); });
  if (!tr.steps.length) return false;
  dispatch?.(tr);
  return true;
};
const toggleList = (kind: 'bullet' | 'ordered'): Command => (state, dispatch) => {
  let all = true;
  eachText(state, (n) => { if (n.attrs.list !== kind) all = false; });
  const tr = state.tr;
  eachText(state, (n, pos) => tr.setNodeMarkup(pos, paragraph, all ? PLAIN : { list: kind, marker: kind === 'bullet' ? '-' : '1.', indent: n.attrs.indent || 0 }));
  dispatch?.(tr);
  return true;
};
const toggleHeading = (level: number): Command => (state, dispatch, view) => {
  const on = state.selection.$from.parent.type === heading && state.selection.$from.parent.attrs.level === level;
  return setBlockType(on ? paragraph : heading, on ? PLAIN : { level })(state, dispatch, view);
};
/** Номери в нумерованому списку йдуть підряд. */
const renumber = new Plugin({
  appendTransaction(trs, _old, state) {
    if (!trs.some((t) => t.docChanged)) return null;
    let tr: Transaction | null = null;
    const counters: (number | undefined)[] = [];
    state.doc.forEach((node, offset) => {
      if (node.type !== paragraph || !node.attrs.list) { counters.length = 0; return; }
      const level = node.attrs.indent as number;
      if (node.attrs.list === 'bullet') { counters.length = level; return; }
      counters.length = level + 1;
      const m = /^(\d+)([.)])$/.exec(node.attrs.marker);
      const n = counters[level] === undefined ? Number(m?.[1] ?? 1) : counters[level]! + 1;
      counters[level] = n;
      const marker = `${n}${m?.[2] ?? '.'}`;
      if (marker !== node.attrs.marker) (tr ||= state.tr).setNodeMarkup(offset, null, { ...node.attrs, marker });
    });
    return tr;
  },
});

/* ---------- Зображення ---------- */
function insertBlock(view: EditorView, node: PMNode, at?: number) {
  const tr = view.state.tr;
  const $pos = view.state.doc.resolve(at ?? view.state.selection.from);
  let from: number;
  if (!$pos.depth) { from = $pos.pos; tr.insert(from, node); }
  else {
    const block = $pos.node(1);
    if (block.type === paragraph && !block.content.size) { from = $pos.before(1); tr.replaceWith(from, $pos.after(1), node); }
    else {
      if (!$pos.parentOffset) from = $pos.before(1);
      else if ($pos.parentOffset === block.content.size) from = $pos.after(1);
      else { tr.split($pos.pos); from = $pos.pos + 1; }
      tr.insert(from, node);
    }
  }
  const after = from + node.nodeSize;
  // Після зображення завжди є куди писати далі.
  if (after === tr.doc.content.size) tr.insert(after, paragraph.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1));
  view.dispatch(tr.scrollIntoView());
}
async function addImages(view: EditorView, files: File[], at?: number) {
  let pos = at;
  for (const file of files) {
    try {
      const prepared = await prepareInline(file);
      const id = await addAttachment(prepared);
      if (!id || view.isDestroyed) return;
      insertBlock(view, image.create({ id, alt: prepared.name }), pos);
      pos = undefined;
    } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
  }
}
const imagesIn = (data: DataTransfer | null) => [...(data?.files || [])].filter((f) => f.type.startsWith('image/'));

class ImageView implements NodeView {
  dom: HTMLDivElement;
  private frame: HTMLDivElement;
  private img: HTMLImageElement;
  private note: HTMLSpanElement;
  private off: () => void;

  constructor(private node: PMNode, private view: EditorView, private getPos: () => number | undefined) {
    this.dom = document.createElement('div');
    this.frame = document.createElement('div');
    this.frame.className = 'rt-frame';
    this.img = document.createElement('img');
    this.img.draggable = false;
    this.note = document.createElement('span');
    this.note.className = 'rt-missing';
    const tools = document.createElement('div');
    tools.className = 'rt-img-tools';
    const button = (label: string, title: string, run: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', run);
      tools.append(b);
    };
    button('⇤', 'Ліворуч', () => this.set({ align: 'left' }));
    button('↔', 'По центру', () => this.set({ align: 'center' }));
    button('⇥', 'Праворуч', () => this.set({ align: 'right' }));
    button('−', 'Менше зображення', () => this.set({ width: Math.max(10, this.node.attrs.width - 10) }));
    button('+', 'Більше зображення', () => this.set({ width: Math.min(100, this.node.attrs.width + 10) }));
    button('↑', 'Перемістити вище', () => this.move(-1));
    button('↓', 'Перемістити нижче', () => this.move(1));
    button('✕', 'Видалити зображення', () => this.remove());
    const handle = document.createElement('span');
    handle.className = 'rt-resize';
    handle.title = 'Потягніть, щоб змінити розмір';
    handle.addEventListener('pointerdown', (e) => this.resize(e));
    this.frame.append(this.img, this.note, handle);
    this.dom.append(this.frame, tools);
    this.render();
    // Зображення може з’явитися пізніше: наприклад, після синхронізації.
    this.off = onStore(() => { if (!this.img.getAttribute('src')) void this.load(); });
  }
  private render() {
    const { alt, width, align } = this.node.attrs;
    this.dom.classList.add('rt-image');
    for (const a of ['left', 'center', 'right']) this.dom.classList.toggle(`align-${a}`, a === align);
    this.frame.style.width = `${width}%`;
    this.img.alt = alt;
    void this.load();
  }
  private async load() {
    const id = this.node.attrs.id as string;
    if (!attachmentUrl(id)) await loadAttachment(id).catch(() => {});
    if (id !== this.node.attrs.id) return;
    const url = attachmentUrl(id);
    if (url) { if (this.img.getAttribute('src') !== url) this.img.src = url; } else this.img.removeAttribute('src');
    this.img.hidden = !url;
    this.note.textContent = url ? '' : `Зображення «${this.node.attrs.alt}» ще немає на цьому комп’ютері.`;
  }
  private set(attrs: Record<string, unknown>) {
    const pos = this.getPos();
    if (pos === undefined || !this.view.editable) return;
    const tr = this.view.state.tr.setNodeMarkup(pos, null, { ...this.node.attrs, ...attrs });
    this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
  }
  private move(dir: -1 | 1) {
    const pos = this.getPos();
    if (pos === undefined || !this.view.editable) return;
    const { doc } = this.view.state;
    const index = doc.resolve(pos).index(0);
    if (index + dir < 0 || index + dir >= doc.childCount) return;
    const other = doc.child(index + dir);
    const to = dir < 0 ? pos - other.nodeSize : pos + other.nodeSize;
    const tr = this.view.state.tr.delete(pos, pos + this.node.nodeSize).insert(to, this.node);
    this.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, to)).scrollIntoView());
  }
  private remove() {
    const pos = this.getPos();
    if (pos === undefined || !this.view.editable) return;
    this.view.dispatch(this.view.state.tr.delete(pos, pos + this.node.nodeSize));
    this.view.focus();
  }
  private resize(e: PointerEvent) {
    if (!this.view.editable) return;
    e.preventDefault();
    const start = e.clientX, from = this.frame.offsetWidth, full = this.dom.clientWidth || 1;
    // Центроване зображення росте в обидва боки, притиснуте праворуч — уліво.
    const align = this.node.attrs.align;
    const factor = align === 'center' ? 2 : align === 'right' ? -1 : 1;
    let width = this.node.attrs.width as number;
    const move = (ev: PointerEvent) => {
      width = Math.max(10, Math.min(100, Math.round(((from + (ev.clientX - start) * factor) / full) * 100)));
      this.frame.style.width = `${width}%`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      this.set({ width });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
  update(node: PMNode) {
    if (node.type !== image) return false;
    this.node = node;
    this.render();
    return true;
  }
  stopEvent(e: Event) { return !!(e.target as Element).closest?.('.rt-img-tools, .rt-resize'); }
  ignoreMutation() { return true; }
  destroy() { this.off(); }
}

/* ---------- Набір «на льоту»: «- », «1. », «## » ---------- */
function shortcut(view: EditorView, from: number, to: number, text: string) {
  if (text !== ' ' || from !== to) return false;
  const $from = view.state.doc.resolve(from);
  const node = $from.parent;
  if (node.type !== paragraph || node.attrs.list) return false;
  const before = node.textBetween(0, $from.parentOffset);
  const m = /^(#{1,3}|[-*]|1[.)])$/.exec(before);
  if (!m) return false;
  const tr = view.state.tr.delete($from.start(), from);
  if (m[1].startsWith('#')) tr.setNodeMarkup($from.before(), heading, { level: m[1].length });
  else tr.setNodeMarkup($from.before(), null, { list: /\d/.test(m[1]) ? 'ordered' : 'bullet', marker: /\d/.test(m[1]) ? m[1] : '-', indent: 0 });
  view.dispatch(tr);
  return true;
}

function newState(value: string) {
  return EditorState.create({
    doc: toDoc(value),
    plugins: [
      history(),
      keymap({
        'Mod-b': toggleMark(bold), 'Mod-i': toggleMark(italic), 'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo,
        Enter: splitListItem, 'Shift-Enter': chainCommands(splitListItem, baseKeymap.Enter), Backspace: unstyle, Tab: indent(1), 'Shift-Tab': indent(-1),
      }),
      keymap(baseKeymap),
      dropCursor({ color: 'var(--gold)', width: 2 }),
      gapCursor(),
      renumber,
    ],
  });
}

/* ---------- Компонент ---------- */
export default function RichEditor({ id, value, onChange, rows = 3, placeholder = '', labelledBy }: {
  id: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; labelledBy?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const last = useRef(value);
  const change = useRef(onChange);
  change.current = onChange;
  const [, setTick] = useState(0);
  const [linking, setLinking] = useState<{ href: string } | null>(null);
  const editable = canEdit();

  useEffect(() => {
    last.current = value;
    const v = new EditorView(host.current!, {
      state: newState(value),
      editable: () => canEdit(),
      attributes: { id, class: 'rt-body', role: 'textbox', 'aria-multiline': 'true', ...(labelledBy ? { 'aria-labelledby': labelledBy } : {}) },
      nodeViews: { image: (node, ed, getPos) => new ImageView(node, ed, getPos) },
      dispatchTransaction(tr) {
        const state = v.state.apply(tr);
        v.updateState(state);
        if (tr.docChanged) {
          const text = fromDoc(state.doc);
          if (text !== last.current) { last.current = text; change.current(text); }
        }
        setTick((n) => n + 1);
      },
      handleTextInput: (ed, from, to, text) => shortcut(ed, from, to, text),
      handlePaste(ed, event) {
        const files = imagesIn(event.clipboardData);
        // Word кладе в буфер і текст, і його «фото»: тоді потрібен текст.
        if (!files.length || event.clipboardData?.getData('text/plain').trim()) return false;
        void addImages(ed, files);
        return true;
      },
      handleDrop(ed, event, _slice, moved) {
        const files = moved ? [] : imagesIn((event as DragEvent).dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        void addImages(ed, files, ed.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY })?.pos);
        return true;
      },
      handleClick(ed, pos, event) {
        const mark = link.isInSet(ed.state.doc.resolve(pos).marks());
        if (!mark || !(event.ctrlKey || event.metaKey || !ed.editable)) return false;
        openLink(mark.attrs.href);
        return true;
      },
      clipboardTextSerializer: (slice) => slice.content.textBetween(0, slice.content.size, '\n', ''),
      clipboardTextParser: (text) => new Slice(toDoc(text).content, 1, 1),
    });
    view.current = v;
    setTick((n) => n + 1);
    return () => { v.destroy(); view.current = null; };
  }, []);

  // Значення змінили ззовні (синхронізація, імпорт, повернення з історії).
  useEffect(() => {
    const v = view.current;
    if (!v || value === last.current) return;
    last.current = value;
    const at = v.state.selection.from;
    const state = newState(value);
    v.updateState(state.apply(state.tr.setSelection(TextSelection.near(state.doc.resolve(Math.min(at, state.doc.content.size))))));
    setTick((n) => n + 1);
  }, [value]);

  const state = view.current?.state;
  const run = (command: Command) => { const v = view.current!; command(v.state, v.dispatch, v); v.focus(); };
  const marked = (type: typeof bold) => {
    if (!state) return false;
    const { from, to, empty, $from } = state.selection;
    return empty ? !!type.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, type);
  };
  const block = state?.selection.$from.parent;
  const tool = (label: React.ReactNode, title: string, active: boolean | null, command: Command | (() => void), extra = '') => (
    <button type="button" className={`rt-tool ${extra}`} title={title} aria-label={title} aria-pressed={active ?? undefined}
      onMouseDown={(e) => e.preventDefault()} onClick={() => (command.length ? run(command as Command) : (command as () => void)())}>{label}</button>
  );
  const startLink = () => {
    const s = view.current!.state;
    const mark = link.isInSet(s.selection.$from.marks()) || s.doc.nodeAt(s.selection.from)?.marks.find((m) => m.type === link);
    setLinking({ href: mark?.attrs.href || '' });
  };
  const applyLink = (href: string, title?: string) => {
    const v = view.current!;
    let { from, to, empty } = v.state.selection;
    // Курсор усередині посилання: міняємо його все.
    if (empty) {
      const $from = v.state.selection.$from;
      $from.parent.forEach((child, offset) => {
        const start = $from.start() + offset;
        if (link.isInSet(child.marks) && from >= start && from <= start + child.nodeSize) { from = start; to = start + child.nodeSize; }
      });
      empty = from === to;
    }
    const tr = v.state.tr;
    if (!href) tr.removeMark(from, to, link);
    else if (empty) {
      const text = title || href;
      tr.insert(from, schema.text(text, [link.create({ href })]));
      tr.setSelection(TextSelection.create(tr.doc, from + text.length));
    } else tr.removeMark(from, to, link).addMark(from, to, link.create({ href }));
    v.dispatch(tr);
    setLinking(null);
    v.focus();
  };
  const submitLink = (raw: string) => {
    let href = raw.trim();
    if (href && !/^(https?:|mailto:|#)/.test(href)) href = `https://${href}`;
    if (/[()\s]/.test(href)) return toast('Адреса не може містити пробіли чи дужки.');
    applyLink(href);
  };
  const pickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (files.length && view.current) void addImages(view.current, files).then(() => view.current?.focus());
  };
  const records = linking ? LINKABLE.flatMap((k) => list(k)) : [];

  return (
    <div className={`rt${editable ? ' editable' : ''}${linking ? ' linking' : ''}`}>
      {editable && (
        <div className="rt-toolbar" role="toolbar" aria-label="Оформлення тексту">
          {tool(<b>Ж</b>, 'Жирний (Ctrl+B)', marked(bold), toggleMark(bold))}
          {tool(<i>К</i>, 'Курсив (Ctrl+I)', marked(italic), toggleMark(italic))}
          <span className="rt-gap" />
          {tool('Заголовок', 'Заголовок', block?.type === heading && block.attrs.level === 2, toggleHeading(2))}
          {tool('Підзаголовок', 'Підзаголовок', block?.type === heading && block.attrs.level === 3, toggleHeading(3))}
          {tool('• Список', 'Маркований список', block?.attrs.list === 'bullet', toggleList('bullet'))}
          {tool('1. Список', 'Нумерований список', block?.attrs.list === 'ordered', toggleList('ordered'))}
          <span className="rt-gap" />
          {tool('Посилання', 'Посилання', marked(link), startLink)}
          <label className="rt-tool filebtn" title="Вставити зображення з комп’ютера (або перетягніть чи натисніть Ctrl+V)">Зображення
            <input type="file" multiple accept={INLINE_TYPES.join(',')} aria-label="Вставити зображення" onChange={pickFiles} />
          </label>
          <span className="spacer" />
          {tool('↶', 'Скасувати (Ctrl+Z)', null, undo)}
          {tool('↷', 'Повторити (Ctrl+Y)', null, redo)}
        </div>
      )}
      {linking && (
        <div className="rt-link" role="group" aria-label="Посилання">
          <input autoFocus aria-label="Адреса посилання" placeholder="https://… або оберіть запис" value={linking.href.startsWith('#') ? '' : linking.href}
            onChange={(e) => setLinking({ href: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submitLink(linking.href); } if (e.key === 'Escape') { e.stopPropagation(); setLinking(null); view.current?.focus(); } }} />
          <Select aria-label="Посилання на запис" value="" onChange={(e) => { const x = get(e.target.value); if (x) applyLink(`#${hrefFor(x)}`, nameOf(x)); }}>
            <option value="">на запис…</option>
            {records.map((x) => <option key={x.id} value={x.id}>{`${nameOf(x)} — ${KIND_LABEL[x.kind]}`}</option>)}
          </Select>
          <button type="button" className="btn small" onClick={() => submitLink(linking.href)}>Застосувати</button>
          <button type="button" className="btn small ghost" onClick={() => applyLink('')}>Прибрати посилання</button>
          <button type="button" className="btn small ghost" onClick={() => setLinking(null)}>Закрити</button>
        </div>
      )}
      <div className="rt-area" style={{ '--rows': rows } as React.CSSProperties}>
        {!value && placeholder && <span className="rt-placeholder" aria-hidden="true">{placeholder}</span>}
        <div ref={host} />
      </div>
    </div>
  );
}

/* ---------- Читання ---------- */
const textOf = (runs: Run[]) => runs.map((r, i) => {
  let node: React.ReactNode = r.text;
  if (r.italic) node = <em>{node}</em>;
  if (r.bold) node = <strong>{node}</strong>;
  if (r.link) node = <a href={r.link} title={r.link} onClick={(e) => { e.preventDefault(); openLink(r.link!); }}>{node}</a>;
  return <React.Fragment key={i}>{node}</React.Fragment>;
});

/** Той самий текст для читання: в оглядах. */
export function RichView({ text, className = '' }: { text: string; className?: string }) {
  const [, setLoaded] = useState(0);
  const ids = imageIds(text).join();
  useEffect(() => { void Promise.all(ids.split(',').map((id) => loadAttachment(id))).then(() => setLoaded((n) => n + 1)); }, [ids]);
  return (
    <div className={`rt-view ${className}`}>
      {parseRich(text).map((b, i) => {
        if (b.type === 'img') {
          const url = attachmentUrl(b.id);
          return <div key={i} className={`rt-image align-${b.align}`}>{url ? <img src={url} alt={b.alt} style={{ width: `${b.width}%` }} /> : <span className="rt-missing">{b.alt}</span>}</div>;
        }
        if (b.type === 'h') { const H = `h${b.level + 2}` as 'h3'; return <H key={i} data-level={b.level}>{textOf(b.runs)}</H>; }
        if (b.type === 'li') return <p key={i} className={`li ${b.list}`} data-marker={b.marker} style={{ '--indent': b.indent } as React.CSSProperties}>{textOf(b.runs)}</p>;
        return <p key={i}>{b.runs.length ? textOf(b.runs) : <br />}</p>;
      })}
    </div>
  );
}
