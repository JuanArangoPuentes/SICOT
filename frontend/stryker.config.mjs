// Prueba de mutación del frontend (MDL-152): cambia el código a propósito —un
// `<` por un `<=`, un `&&` por un `||`— y mira si alguna prueba lo nota. Un
// cambio que nadie nota es una prueba que falta.
//
// Stryker NO está en las dependencias del proyecto: trae avisos moderados
// (minimatch, qs) y unas 2.700 líneas al package-lock, y solo se usa a mano.
// Se instala sin tocar package.json ni el lock y se corre así (unos 30 min):
//
//   npm i --no-save @stryker-mutator/core@10.3.0 @stryker-mutator/vitest-runner@10.3.0
//   npx stryker run
//
// El informe queda en reports/mutacion/ (no se versiona).
export default {
  testRunner: 'vitest',
  // Los módulos donde un error no se ve en la pantalla y llega igual a un
  // documento o al servidor: la cola sin red, las fechas y la ficha del contrato.
  mutate: ['src/services/colaDeCambios.ts', 'src/services/format.ts', 'src/components/gestion/lecturaDeLaFicha.ts'],
  vitest: { related: true },
  coverageAnalysis: 'perTest',
  reporters: ['clear-text', 'html'],
  htmlReporter: { fileName: 'reports/mutacion/index.html' },
  concurrency: 2,
  timeoutMS: 20000,
  thresholds: { high: 90, low: 80, break: null },
}
