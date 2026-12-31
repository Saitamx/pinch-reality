type Child = Node | string | null | false | undefined
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) (e as any)[k] = v; else if (k === 'class') e.className = v as string; else if (k in e && k !== 'list' && typeof v !== 'string') (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : String(v)) }
  e.append(...kids.filter((c): c is Node | string => !!c)); return e
}
export const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T
/** Actualiza solo si cambió. Evita recalcular la página en cada fotograma. */
export function put(e: HTMLElement, s: string) { if (e.textContent !== s) e.textContent = s }
export function show(e: HTMLElement, v: boolean) { if (e.hidden === v) e.hidden = !v }
export function dis(e: HTMLButtonElement | HTMLInputElement | HTMLSelectElement, v: boolean) { if (e.disabled !== v) e.disabled = v }
export function pickFile(accept: string): Promise<File | null> { return new Promise(ok => { const i = h('input', { type: 'file', accept }); i.onchange = () => ok(i.files?.[0] ?? null); i.oncancel = () => ok(null); i.click() }) }
export function seg<T extends string>(label: string, opts: [T, string][], get: () => T, set: (v: T) => void) {
  const g = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }), bs = opts.map(([v, s]) => { const b = h('button', { type: 'button', role: 'radio', onclick: () => { set(v); sync() } }, s); b.dataset.v = v; return b })
  const sync = () => bs.forEach((b, i) => { const on = opts[i][0] === get(); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1 })
  g.onkeydown = e => { const i = opts.findIndex(o => o[0] === get()), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); e.stopPropagation(); const n = (i + d + opts.length) % opts.length; if (!bs[n].disabled) { set(opts[n][0]); sync(); bs[n].focus() } } }
  g.append(...bs); sync(); return Object.assign(g, { sync, bs })
}
