// A closed catalogue of functions, not a JavaScript evaluator.
export const curves = {
  linear: { python: 'a*x', value: (a: number, x: number) => a * x },
  power: { python: 'x**a', value: (a: number, x: number) => x ** a },
  log: { python: 'np.log1p(a*x)', value: (a: number, x: number) => Math.log1p(a * x) },
  decay: { python: 'np.exp(-a*x)', value: (a: number, x: number) => Math.exp(-a * x) },
  sine: { python: 'np.sin(a*x)', value: (a: number, x: number) => Math.sin(a * x) },
  sigmoid: {
    python: '1/(1+np.exp(-a*(x-3)))',
    value: (a: number, x: number) => 1 / (1 + Math.exp(-a * (x - 3))),
  },
  gaussian: {
    python: 'np.exp(-(x-3)**2/(2*a**2))',
    value: (a: number, x: number) => Math.exp(-((x - 3) ** 2) / (2 * a * a)),
  },
}
export type Curve = keyof typeof curves
export const chartInstruction = `Если для вопроса о коде или визуализации подходит одна из функций на [0,6], добавь одну метку <forma-plot>имя</forma-plot>, имя из списка: ${Object.entries(
  curves,
)
  .map(([k, v]) => k + '=' + v.python)
  .join(
    '; ',
  )}. Это локальная интерактивная иллюстрация при a от 0.1 до 4, не данные исследования. Не подгоняй нерелевантный график. Не добавляй метку для остальных вопросов.`
export function parsePlot(answer: string) {
  const match = /<forma-plot>([a-z]+)<\/forma-plot>/.exec(answer)
  if (!match || !Object.hasOwn(curves, match[1])) return { text: answer }
  return { text: answer.replace(match[0], '').trim(), curve: match[1] as Curve }
}
export function plot(curve: Curve, a: number) {
  const ys = Array.from({ length: 121 }, (_, i) => curves[curve].value(a, i / 20))
  const limits = [...ys, ...Array.from({ length: 121 }, (_, i) => curves[curve].value(1, i / 20))]
  const min = Math.min(...limits, 0),
    max = Math.max(...limits, 1)
  const project = (v: number) => 180 - ((v - min) / (max - min)) * 160
  return {
    ys,
    min,
    max,
    base: project(0),
    points: ys.map((y, i) => `${i * 4},${project(y)}`).join(' '),
    code: `import numpy as np
import matplotlib.pyplot as plt
a = ${a}
x = np.linspace(0, 6, 121)
y = ${curves[curve].python}
plt.plot(x, y)
plt.ylim(${min}, ${max})
plt.show()`,
  }
}
