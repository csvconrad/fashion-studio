import { createContext, useContext } from 'react';
import type { Entity } from '../../core/data/index.ts';

export const BrandContext = createContext<Entity<'brand'> | null>(null);

export function useBrand(): Entity<'brand'> {
  const brand = useContext(BrandContext);
  if (!brand) throw new Error('useBrand must be used inside the brand gate');
  return brand;
}
