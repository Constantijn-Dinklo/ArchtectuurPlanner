export const KINDS = ['field', 'object'] as const;
export type Kind = typeof KINDS[number];
