import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { useBasket } from './useBasket';

const product = (overrides = {}) => ({
  id: 'p1',
  name: 'Cosy Scarf Pattern',
  price: 4.99,
  image: 'scarf.jpg',
  category: 'Scarves',
  stock: 'In stock',
  ...overrides,
});

beforeEach(() => localStorage.clear());

describe('useBasket – addToBasket', () => {
  it('adds a new item with quantity 1', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product()));
    expect(result.current.basket).toHaveLength(1);
    expect(result.current.basket[0]).toMatchObject({ id: 'p1', quantity: 1, name: 'Cosy Scarf Pattern' });
  });

  it('increments quantity when the same item is added again', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product()));
    act(() => result.current.addToBasket(product()));
    expect(result.current.basket).toHaveLength(1);
    expect(result.current.basket[0].quantity).toBe(2);
  });

  it('adds distinct items as separate entries', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product({ id: 'p1' })));
    act(() => result.current.addToBasket(product({ id: 'p2', name: 'Hat Pattern' })));
    expect(result.current.basket).toHaveLength(2);
  });

  it('uses title as fallback name when name is absent', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket({ id: 'p3', title: 'Mittens Pattern', price: 3.5 }));
    expect(result.current.basket[0].name).toBe('Mittens Pattern');
  });

  it('defaults price to 0 when neither price nor priceAmount is provided', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket({ id: 'p4', name: 'Free Pattern' }));
    expect(result.current.basket[0].price).toBe(0);
  });
});

describe('useBasket – removeFromBasket', () => {
  it('removes the item with the given id', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product({ id: 'p1' })));
    act(() => result.current.addToBasket(product({ id: 'p2', name: 'Hat' })));
    act(() => result.current.removeFromBasket('p1'));
    expect(result.current.basket).toHaveLength(1);
    expect(result.current.basket[0].id).toBe('p2');
  });

  it('is a no-op when the id is not in the basket', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product()));
    act(() => result.current.removeFromBasket('nonexistent'));
    expect(result.current.basket).toHaveLength(1);
  });
});

describe('useBasket – updateQuantity', () => {
  it('increases quantity by the given delta', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product()));
    act(() => result.current.updateQuantity('p1', 2));
    expect(result.current.basket[0].quantity).toBe(3);
  });

  it('decreases quantity by the given delta', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product()));
    act(() => result.current.addToBasket(product()));
    act(() => result.current.updateQuantity('p1', -1));
    expect(result.current.basket[0].quantity).toBe(1);
  });

  it('removes the item when quantity reaches zero', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product()));
    act(() => result.current.updateQuantity('p1', -1));
    expect(result.current.basket).toHaveLength(0);
  });
});

describe('useBasket – clearBasket', () => {
  it('empties the basket', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product({ id: 'p1' })));
    act(() => result.current.addToBasket(product({ id: 'p2', name: 'Hat' })));
    act(() => result.current.clearBasket());
    expect(result.current.basket).toHaveLength(0);
  });
});

describe('useBasket – basketCount', () => {
  it('reflects the total quantity across all items', () => {
    const { result } = renderHook(() => useBasket());
    act(() => result.current.addToBasket(product({ id: 'p1' })));
    act(() => result.current.addToBasket(product({ id: 'p1' })));
    act(() => result.current.addToBasket(product({ id: 'p2', name: 'Hat' })));
    expect(result.current.basketCount).toBe(3);
  });
});
