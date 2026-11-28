// Estado de una pantalla en el paso k (ARTIFACT_SPEC.md §4):
// objetos iniciales + changes de los pasos 1..k, en orden. k = 0 es el estado inicial.
// Lo usan el player (para pintar) y el editor (para el modo grabación).

export function estadoPantalla(pantalla, k, extra = []) {
  const objetos = new Map(pantalla.objects.map((o) => [o.id, structuredClone(o)]));
  const aplicar = (c) => {
    const o = objetos.get(c.object);
    if (o) o[c.property] = structuredClone(c.value);
  };
  (pantalla.steps ?? []).slice(0, k).forEach((paso) => paso.changes.forEach(aplicar));
  extra.forEach(aplicar);
  return objetos;
}
