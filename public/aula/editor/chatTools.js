// What the editor's chat needs besides the chat itself (back: /subjects/:id/materials,
// /subjects/:id/plan, /subjects/:id/generate, /generation-jobs/:id):
//   - the subject's material (PDFs, notes), uploaded with the chat's 📎 and shown as chips;
//     the active ones go with every request to the AI;
//   - plans and jobs for several artifacts at once (a whole topic, existing or new).
import { request } from '../datos.js';

const enc = encodeURIComponent;
export const MAX_ARTIFACTS = 8;
export const POLL_MS = 3000;

export function createChatTools(subjectId) {
  const offKey = `learn2code:v1:materials-off:${subjectId}`;
  let materials = [];
  let loaded = false;

  const readOff = () => { try { return new Set(JSON.parse(localStorage.getItem(offKey)) ?? []); } catch { return new Set(); } };
  const writeOff = (ids) => { try { localStorage.setItem(offKey, JSON.stringify([...ids])); } catch { /* private mode */ } };

  return {
    /** The subject's materials, each with `active` (all are active unless the teacher turned it off). */
    async load() {
      materials = await request(`/subjects/${enc(subjectId)}/materials`);
      loaded = true;
      const off = readOff();
      const known = new Set(materials.map((m) => m.id));
      writeOff([...off].filter((id) => known.has(id)));
      return this.list();
    },
    list() {
      const off = readOff();
      return materials.map((m) => ({ ...m, active: !off.has(m.id) }));
    },
    get loaded() { return loaded; },
    async upload(file) {
      const body = new FormData();
      body.append('file', file);
      const material = await request(`/subjects/${enc(subjectId)}/materials`, { metodo: 'POST', cuerpo: body });
      materials.push(material);
      return material;
    },
    async remove(id) {
      await request(`/materials/${enc(id)}`, { metodo: 'DELETE' });
      materials = materials.filter((m) => m.id !== id);
    },
    toggle(id) {
      const off = readOff();
      if (off.has(id)) off.delete(id); else off.add(id);
      writeOff(off);
    },
    activeIds() { return this.list().filter((m) => m.active).map((m) => m.id); },
    /** For /ai/chat: the back adds the active material to the prompt. */
    chatMaterials() {
      const ids = this.activeIds();
      return ids.length ? { subject_id: subjectId, material_ids: ids } : null;
    },

    /** where: { topic_id } or { new_topic: { title, description } } */
    plan(body) { return request(`/subjects/${enc(subjectId)}/plan`, { metodo: 'POST', cuerpo: body }); },
    generate(body) { return request(`/subjects/${enc(subjectId)}/generate`, { metodo: 'POST', cuerpo: body }); },
    job(id) { return request(`/generation-jobs/${enc(id)}`); },
  };
}
