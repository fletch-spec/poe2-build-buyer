import { HOST, icons } from './icondata.js';

const bases = Object.keys(icons).sort((a, b) => b.length - a.length);
/** Official picture for an item, or '' when there is none. Magic items carry their base inside their name. */
export function iconFor(item) {
  if (!item) return '';
  const own = (n) => (n && Object.hasOwn(icons, n) ? n : '');
  const key = item.rarity === 'UNIQUE' ? own(item.name) : own(item.base) || own(item.name) || bases.find((b) => ` ${item.name} `.includes(` ${b} `)) || '';
  return key && HOST + icons[key];
}
