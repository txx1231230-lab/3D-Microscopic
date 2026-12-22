import { Mode } from '../engine/material';
/** Every mode shows the same little ciliate, imaged the way that instrument would see it. */
export function modeIcon(m: Mode | 'auto'): string {
  const id = 'mi' + m; const body = 'M7.2 20.6C5.6 16.2 9 10.4 14.6 7.9c4.6-2 8.6-1.5 9.9 1.3 1.6 3.4-.7 8.6-5.4 11.8-4.6 3.1-10.3 3.8-11.9-.4z'; const nuc = '<ellipse cx="15.6" cy="15.4" rx="3.9" ry="2.3" transform="rotate(-34 15.6 15.4)"/>'; const wrap = (bg: string, inner: string, defs = '') => `<svg viewBox="0 0 32 32" aria-hidden="true"><defs><clipPath id="${id}c"><circle cx="16" cy="16" r="14.5"/></clipPath>${defs}</defs><g clip-path="url(#${id}c)"><rect width="32" height="32" fill="${bg}"/>${inner}</g></svg>`;
  switch (m) {
    case 'auto': return wrap('#0b3640', `<path d="M32 0V32H0z" fill="#8d9390"/><path d="${body}" fill="#bfe6d8" fill-opacity=".35" stroke="#e9fff6" stroke-width="1.2"/><g fill="#ffd38a">${nuc}</g>`);
    case Mode.Cine: return wrap('#0a3a45', `<path d="${body}" fill="url(#${id}g)" stroke="#e6fff8" stroke-width="1"/><g fill="#ffc46b">${nuc}</g><circle cx="20.6" cy="11.6" r="1.5" fill="#e9fbff"/>`, `<radialGradient id="${id}g"><stop offset="0" stop-color="#5fc7a2" stop-opacity=".25"/><stop offset="1" stop-color="#c9ffe9" stop-opacity=".8"/></radialGradient>`);
    case Mode.Brightfield: return wrap('#e9e8dc', `<path d="${body}" fill="#c3c9ae" stroke="#5a6450" stroke-width="1"/><g fill="#8b8f79">${nuc}</g><circle cx="20.6" cy="11.6" r="1.3" fill="#a5752f"/>`);
    case Mode.Darkfield: return wrap('#000', `<path d="${body}" fill="#0e1c22" stroke="#bfeaff" stroke-width="1.6"/><g fill="none" stroke="#ffd9a0" stroke-width=".9">${nuc}</g><circle cx="20.6" cy="11.6" r="1" fill="#fff"/>`);
    case Mode.Phase: return wrap('#9aa3a1', `<path d="${body}" fill="none" stroke="#f4faf8" stroke-width="4"/><path d="${body}" fill="#59625f"/><g fill="#2c3331">${nuc}</g>`);
    case Mode.DIC: return wrap('#8f99a6', `<path d="${body}" transform="translate(-.9 -.9)" fill="#dfe5ec"/><path d="${body}" transform="translate(.9 .9)" fill="#3e4753"/><path d="${body}" fill="#8f99a6"/><g fill="#a9b3bf" stroke="#4a5461" stroke-width=".5">${nuc}</g>`);
    case Mode.Fluorescence: return wrap('#01040a', `<path d="${body}" fill="#03170f" stroke="#2bff8a" stroke-width="1.3"/><g fill="#4a7dff">${nuc}</g><circle cx="20.6" cy="11.6" r="1.6" fill="#ff3a1e"/><circle cx="10.6" cy="19.2" r="1.3" fill="#ff3a1e"/>`);
    case Mode.SEM: return wrap('#1b1d1e', `<path d="${body}" fill="url(#${id}g)" stroke="#f3f3f0" stroke-width=".9"/><path d="M10 18.6c3-4.6 7-7.8 12.4-8.6M9.6 20.8c4.6-.4 9.4-4 12.8-8.8" fill="none" stroke="#5c5f60" stroke-width=".7"/>`, `<linearGradient id="${id}g" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8e8e4"/><stop offset="1" stop-color="#6e7172"/></linearGradient>`);
    default: return wrap('#d4d3cd', `<path d="${body}" fill="#b9b8b2" stroke="#1d1f20" stroke-width="1.3"/><g fill="#6d6e6c" stroke="#1d1f20" stroke-width=".6">${nuc}</g><path d="M9.6 19.2l2-1.4M11 14.6l2.2.4M21.4 13.4l1.6-1.8" stroke="#1d1f20" stroke-width=".9"/>`);
  }
}
