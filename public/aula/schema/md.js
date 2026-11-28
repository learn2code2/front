// Markdown limitado (ARTIFACT_SPEC §3.1): negrita, cursiva, `código` en línea y listas.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function mdLinea(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
}

export function md(texto) {
  return String(texto ?? '').trim().split(/\n\s*\n/).filter(Boolean).map((bloque) => {
    const lineas = bloque.split('\n');
    if (lineas.every((l) => /^\s*-\s+/.test(l))) return `<ul>${lineas.map((l) => `<li>${mdLinea(l.replace(/^\s*-\s+/, ''))}</li>`).join('')}</ul>`;
    return `<p>${lineas.map(mdLinea).join('<br>')}</p>`;
  }).join('');
}
