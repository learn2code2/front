// Plantillas = artifacts de ejemplo (ARTIFACT_SPEC §9). El editor las copia.
export const PLANTILLAS = [
  { archivo: 'traza-acumulador.json', nombre: 'Traza animada con pregunta', descripcion: 'Código + variables enlazadas + pasos, y una pregunta a mitad de la traza.' },
  { archivo: 'traza-tabla.json', nombre: 'Traza con tabla', descripcion: 'La tabla de traza se rellena paso a paso; pregunta para predecir.' },
  { archivo: 'pila-funciones.json', nombre: 'Pila de llamadas', descripcion: 'Funciones: cómo se apilan y desapilan los marcos.' },
  { archivo: 'explorable-suma.json', nombre: 'Explicación explorable', descripcion: 'El alumno cambia los datos y el código se vuelve a ejecutar.' },
  { archivo: 'flashcards.json', nombre: 'Mazo de repaso', descripcion: 'Tarjetas con opciones, verdadero/falso o para girar; las falladas vuelven.' },
  { archivo: 'pregunta.json', nombre: 'Predice y ejecuta', descripcion: 'Predice la salida y compruébalo ejecutando el código.' },
  { archivo: 'ordena-codigo.json', nombre: 'Ordena el código', descripcion: 'Parsons con distractores y consola.' },
  { archivo: 'encuentra-bug.json', nombre: 'Encuentra el bug', descripcion: 'Código + find_bug + consola con el error.' },
  { archivo: 'completa-hueco.json', nombre: 'Completa el hueco', descripcion: 'Código con {{b1}} + blank con errores esperados.' },
  { archivo: 'completa-ejecuta.json', nombre: 'Completa y ejecuta', descripcion: 'El hueco se comprueba ejecutando tests: vale cualquier solución que funcione.' },
  { archivo: 'simula-burbuja.json', nombre: 'Simula el algoritmo', descripcion: 'El alumno ordena el array como lo haría la burbuja.' },
];
