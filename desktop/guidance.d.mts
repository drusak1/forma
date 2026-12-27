export const feedback: string[]
export function request(
  text: string,
): 'depth' | 'intuition' | 'example' | 'visual' | 'practice' | 'reframe' | 'wait' | 'hint' | undefined
export function guidanceOnly(text: string): boolean
