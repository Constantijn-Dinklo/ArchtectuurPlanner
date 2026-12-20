// A piece of information is a field, or an object that groups fields
export const KINDS = ['field', 'object'] as const;
export type Kind = typeof KINDS[number];
