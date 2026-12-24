/**
 * A number with its noun, singular for exactly one (24 Dec 2026): "1 ride", "2 rides", "0 rides", "1 activity". The one
 * place a sentence's singular and plural are decided; the engine's sentences and the screens' both use it.
 */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
