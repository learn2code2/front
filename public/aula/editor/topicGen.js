// The teacher's material and AI generation of a whole topic (back: /subjects/:id/materials,
// /topics/:id/plan, /topics/:id/generate, /generation-jobs/:id).
//
// Flow: the teacher writes what they want (and picks material) → the AI proposes a plan →
// the teacher edits it → the back writes every artifact in the background → the editor reloads.
import { request } from '../datos.js';

const enc = encodeURIComponent;
const LOCALES = [['es', 'Castellano'], ['ca', 'Català'], ['en', 'English']];
const KINDS = [['theory', 'Teoría'], ['practice', 'Práctica']];
const ITEM_STATUS = {
  pending: ['En cola', ''], generating: ['Escribiendo…', 'working'], ready: ['Listo, guardando…', 'working'],
  saved: ['✓ Guardado', 'ok'], failed: ['✗ No se pudo', 'error'],
};
const POLL_MS = 3000;
const MAX_ARTIFACTS = 8;

/**
 * ctx: { subjectId, h, openModal, closeModal, notify(text), locale,
 *        onGenerated(artifactIds) → reload the editor and open the first one }
 */
export function createTopicTools(ctx) {
  const { subjectId, h } = ctx;
  const chatKey = `learn2code:v1:chat-materials:${subjectId}`;
  let materials = null; // [{ id, filename, chars, size_bytes }]

  const readChatIds = () => { try { return JSON.parse(localStorage.getItem(chatKey)) ?? []; } catch { return []; } };
  const writeChatIds = (ids) => { try { localStorage.setItem(chatKey, JSON.stringify(ids)); } catch { /* private mode */ } };

  async function loadMaterials(force = false) {
    if (!materials || force) materials = await request(`/subjects/${enc(subjectId)}/materials`);
    const known = new Set(materials.map((m) => m.id));
    writeChatIds(readChatIds().filter((id) => known.has(id)));
    return materials;
  }

  const size = (bytes) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);

  // ---------- material ----------
  async function openMaterials() {
    const list = h('div', { class: 'materials-list' }, h('p', { class: 'ayuda' }, 'Cargando…'));
    const input = h('input', { type: 'file', multiple: true, accept: '.pdf,.docx,.txt,.md,.csv,.py,.java,.js,.ts,.c,.cpp,.html,.sql,.tex' });
    const status = h('p', { class: 'ayuda' });
    input.onchange = async () => {
      for (const file of input.files) {
        status.textContent = `Subiendo ${file.name}…`;
        const body = new FormData();
        body.append('file', file);
        try { await request(`/subjects/${enc(subjectId)}/materials`, { metodo: 'POST', cuerpo: body }); }
        catch (e) { ctx.notify(`${file.name}: ${e.message}`); }
      }
      input.value = ''; status.textContent = '';
      await paint(true);
    };
    async function remove(material) {
      if (!confirm(`¿Borrar «${material.filename}»? La IA dejará de usarlo.`)) return;
      try { await request(`/materials/${enc(material.id)}`, { metodo: 'DELETE' }); } catch (e) { ctx.notify(e.message); }
      await paint(true);
    }
    async function paint(force) {
      try { await loadMaterials(force); } catch (e) { list.replaceChildren(h('p', { class: 'error-carga' }, e.message)); return; }
      const chat = new Set(readChatIds());
      list.replaceChildren(...(materials.length ? materials.map((m) => h('div', { class: 'material' },
        h('span', { class: 'material-name', title: m.filename }, `📄 ${m.filename}`),
        h('small', {}, `${size(m.size_bytes)} · ${m.chars.toLocaleString()} caracteres`),
        h('label', { class: 'material-chat', title: 'El chat de la derecha lo tendrá en cuenta al crear o cambiar niveles' },
          h('input', { type: 'checkbox', checked: chat.has(m.id), onchange: (e) => {
            const ids = new Set(readChatIds());
            if (e.target.checked) ids.add(m.id); else ids.delete(m.id);
            writeChatIds([...ids]);
          } }), 'Usar en el chat'),
        h('button', { class: 'mini', title: 'Borrar', onclick: () => remove(m) }, '🗑')))
        : [h('p', { class: 'ayuda' }, 'Todavía no hay material. Sube apuntes, enunciados o ejemplos y la IA se basará en ellos.')]));
    }
    ctx.openModal('Material de la asignatura', h('div', { class: 'form-ia materials' },
      h('p', { class: 'ayuda' }, 'PDF, Word (.docx) o texto. Se guarda solo el texto, y solo lo ves tú y la IA cuando generas contenido.'),
      h('label', { class: 'upload' }, '＋ Subir ficheros', input), status, list));
    await paint(false);
  }

  // ---------- generate a topic ----------
  /** opts: { prompt, auto } — from the chat: the teacher's request, and ask for the plan right away. */
  function openGenerate(topic, opts = {}) { generationDialog({ topic, ...opts }); }
  function openNewTopic() { generationDialog({ topic: null }); }

  function generationDialog({ topic, prompt: initialPrompt = '', auto = false }) {
    const state = { topic, plan: null, request: null };
    const body = h('div', { class: 'form-ia topic-gen' });
    const title = () => (state.topic ? `Generar con IA en «${state.topic.title}»` : 'Nuevo tema con IA');
    ctx.openModal(title(), body);
    askStep();

    async function askStep() {
      let mats = [];
      try { mats = await loadMaterials(); } catch (e) { ctx.notify(e.message); }
      const topicTitle = h('input', { type: 'text', maxlength: 120, placeholder: 'Ej.: Bucles while' });
      const topicDescription = h('input', { type: 'text', maxlength: 1000, placeholder: 'Opcional: de qué va el tema' });
      const prompt = h('textarea', { rows: 4, maxlength: 4000, placeholder: 'Ej.: Explica los bucles while con una traza de una cuenta atrás y añade dos prácticas: predecir valores y ordenar el código. Nivel de 1º de bachillerato.' });
      const checks = mats.map((m) => h('input', { type: 'checkbox', checked: true, value: m.id }));
      const locale = h('select', {}, LOCALES.map(([v, n]) => h('option', { value: v, selected: v === (state.request?.locale ?? ctx.locale) }, n)));
      const language = h('input', { type: 'text', value: state.request?.language ?? 'python', maxlength: 40 });
      const count = h('input', { type: 'number', min: 1, max: MAX_ARTIFACTS, value: state.request?.max_artifacts ?? 5 });
      const go = h('button', { class: 'ia' }, 'Proponer plan');
      if (state.request) prompt.value = state.request.prompt;
      else if (initialPrompt) prompt.value = initialPrompt;

      go.onclick = async () => {
        const text = prompt.value.trim();
        if (!state.topic && !topicTitle.value.trim()) return topicTitle.focus();
        if (!text) return prompt.focus();
        state.request = {
          prompt: text,
          material_ids: checks.filter((c) => c.checked).map((c) => c.value),
          locale: locale.value,
          language: language.value.trim() || 'python',
          max_artifacts: Math.min(MAX_ARTIFACTS, Math.max(1, Number(count.value) || 5)),
        };
        go.disabled = true; go.textContent = 'Pensando el plan… (unos 30 s)';
        try {
          if (!state.topic) {
            state.topic = await request(`/subjects/${enc(subjectId)}/topics`, { metodo: 'POST', cuerpo: { title: topicTitle.value.trim(), description: topicDescription.value.trim() } });
            state.topic.artifacts = [];
            ctx.onTopicCreated?.(state.topic);
          }
          state.plan = await request(`/topics/${enc(state.topic.id)}/plan`, { metodo: 'POST', cuerpo: state.request });
          planStep();
        } catch (e) { ctx.notify(e.message); go.disabled = false; go.textContent = 'Proponer plan'; }
      };

      body.replaceChildren(
        ...(state.topic ? [] : [h('label', {}, 'Título del tema', topicTitle), h('label', {}, 'Descripción', topicDescription)]),
        h('label', {}, '¿Qué quieres que tenga el tema?', prompt),
        mats.length
          ? h('fieldset', { class: 'materials-pick' }, h('legend', {}, 'Material en el que basarse'),
            mats.map((m, i) => h('label', {}, checks[i], ` ${m.filename}`)))
          : h('p', { class: 'ayuda' }, 'Sin material: la IA usará lo que sabe. Puedes subir apuntes en «📎 Material».'),
        h('div', { class: 'gen-options' },
          h('label', {}, 'Idioma del contenido', locale),
          h('label', {}, 'Lenguaje de programación', language),
          h('label', {}, 'Máx. niveles', count)),
        h('div', { class: 'botones' }, go, h('span', { class: 'ayuda' }, 'Primero verás el plan y podrás cambiarlo.')));
      if (auto && !state.request && state.topic && initialPrompt) go.click();
    }

    function planStep() {
      const items = state.plan.artifacts.map((a) => ({ ...a }));
      const list = h('ol', { class: 'plan-list' });
      const generate = h('button', { class: 'ia' });

      const removeItem = (index) => {
        items.splice(index, 1);
        for (const item of items) item.prerequisites = item.prerequisites.filter((p) => p !== index).map((p) => (p > index ? p - 1 : p));
        paint();
      };
      function paint() {
        list.replaceChildren(...items.map((item, i) => h('li', { class: 'plan-item' },
          h('div', { class: 'plan-row' },
            h('input', { type: 'text', value: item.title, maxlength: 200, oninput: (e) => { item.title = e.target.value; } }),
            h('select', { onchange: (e) => { item.kind = e.target.value; } }, KINDS.map(([v, n]) => h('option', { value: v, selected: v === item.kind }, n))),
            h('button', { class: 'mini', title: 'Quitar del plan', onclick: () => removeItem(i) }, '✕')),
          h('textarea', { rows: 2, maxlength: 2000, value: item.goal, oninput: (e) => { item.goal = e.target.value; } }),
          h('div', { class: 'plan-meta' },
            h('small', {}, item.template),
            i > 0 ? h('span', { class: 'plan-prereqs' }, h('small', {}, 'Requiere:'),
              items.slice(0, i).map((_, j) => h('label', { title: items[j].title },
                h('input', { type: 'checkbox', checked: item.prerequisites.includes(j), onchange: (e) => {
                  item.prerequisites = e.target.checked ? [...item.prerequisites, j].sort() : item.prerequisites.filter((p) => p !== j);
                } }), ` ${j + 1}`))) : null))));
        generate.textContent = `✦ Generar ${items.length} ${items.length === 1 ? 'nivel' : 'niveles'}`;
        generate.disabled = !items.length;
      }
      generate.onclick = async () => {
        if (items.some((x) => !x.title.trim())) return ctx.notify('Cada nivel necesita un título.');
        generate.disabled = true;
        try {
          const job = await request(`/topics/${enc(state.topic.id)}/generate`, { metodo: 'POST', cuerpo: { ...state.request, artifacts: items.map((x) => ({ ...x, title: x.title.trim() })) } });
          runStep(job);
        } catch (e) { ctx.notify(e.message); generate.disabled = false; }
      };
      const add = h('button', { class: 'mini', onclick: () => {
        if (items.length >= MAX_ARTIFACTS) return ctx.notify(`Como mucho ${MAX_ARTIFACTS} niveles por vez.`);
        items.push({ title: 'Nuevo nivel', kind: 'practice', goal: '', template: 'Multiple choice', prerequisites: [] }); paint();
      } }, '+ Añadir nivel');
      paint();
      body.replaceChildren(
        h('p', { class: 'plan-summary' }, state.plan.summary),
        list, add,
        h('div', { class: 'botones' },
          h('button', { class: 'mini', onclick: askStep }, '← Cambiar el pedido'), generate,
          h('span', { class: 'ayuda' }, 'Tarda alrededor de un minuto. Puedes cerrar esta ventana: se avisa al acabar.')));
    }

    function runStep(job) {
      const list = h('ul', { class: 'job-list' });
      const footer = h('div', { class: 'botones' });
      let reported = false;
      function paint(j) {
        list.replaceChildren(...j.items.map((item) => {
          const [label, cls] = ITEM_STATUS[item.status] ?? [item.status, ''];
          return h('li', { class: `job-item ${cls}` },
            h('span', {}, item.title), h('span', { class: `chip ${item.kind}` }, item.kind === 'theory' ? 'teoría' : 'práctica'),
            h('span', { class: 'job-status' }, label),
            item.errors.length ? h('details', {}, h('summary', {}, 'Por qué'), h('ul', {}, item.errors.slice(0, 8).map((e) => h('li', {}, e)))) : null);
        }));
      }
      async function poll() {
        let current;
        try { current = await request(`/generation-jobs/${enc(job.id)}`); }
        catch (e) { ctx.notify(e.message); return; }
        paint(current);
        if (current.status === 'running') return setTimeout(poll, POLL_MS);
        const saved = current.items.filter((x) => x.status === 'saved').map((x) => x.artifact_id);
        const failed = current.items.length - saved.length;
        footer.replaceChildren(
          h('span', {}, saved.length ? `✓ ${saved.length} ${saved.length === 1 ? 'nivel creado' : 'niveles creados'}${failed ? `, ${failed} no se pudieron hacer` : ''}.` : 'No se ha podido crear ningún nivel.'),
          h('button', { class: 'primario', onclick: () => ctx.closeModal() }, saved.length ? 'Ver los niveles' : 'Cerrar'));
        if (!reported) {
          reported = true;
          if (!body.isConnected) ctx.notify(saved.length ? `Tema «${state.topic.title}»: ${saved.length} niveles creados con IA.` : 'La generación con IA no ha podido crear niveles.');
          if (saved.length) ctx.onGenerated(saved);
        }
      }
      paint(job);
      footer.replaceChildren(h('span', { class: 'ayuda' }, 'Generando y validando cada nivel…'));
      body.replaceChildren(h('p', {}, `Creando los niveles de «${state.topic.title}»:`), list, footer);
      setTimeout(poll, POLL_MS);
    }
  }

  /** For the per-artifact chat: the material the teacher ticked «Usar en el chat». */
  function chatMaterials() {
    const ids = readChatIds();
    return ids.length ? { subject_id: subjectId, material_ids: ids } : null;
  }

  return { openMaterials, openGenerate, openNewTopic, chatMaterials, loadMaterials };
}
