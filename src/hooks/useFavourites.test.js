import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { useFavourites } from './useFavourites';

const item = (overrides = {}) => ({
  id: 'pat-1',
  title: 'Lacy Shawl',
  difficulty: 'Intermediate',
  yarnWeight: 'Lace',
  description: 'A beautiful lacy shawl.',
  featuredImage: 'shawl.jpg',
  ...overrides,
});

beforeEach(() => localStorage.clear());

describe('useFavourites – toggleFavourite', () => {
  it('adds an item when it is not yet a favourite', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite(item()));
    expect(result.current.favourites).toHaveLength(1);
    expect(result.current.favourites[0].id).toBe('pat-1');
  });

  it('removes an item when it is already a favourite', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite(item()));
    act(() => result.current.toggleFavourite(item()));
    expect(result.current.favourites).toHaveLength(0);
  });

  it('prepends new favourites so most recently added is first', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite(item({ id: 'pat-1' })));
    act(() => result.current.toggleFavourite(item({ id: 'pat-2', title: 'Cable Hat' })));
    expect(result.current.favourites[0].id).toBe('pat-2');
  });

  it('stores the correct fields when adding an object', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite(item()));
    const stored = result.current.favourites[0];
    expect(stored).toMatchObject({
      id: 'pat-1',
      name: 'Lacy Shawl',
      difficulty: 'Intermediate',
      yarnWeight: 'Lace',
      image: 'shawl.jpg',
    });
    expect(stored.addedAt).toBeDefined();
  });

  it('uses name field as fallback when title is absent', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite({ id: 'pat-3', name: 'Slouchy Beanie' }));
    expect(result.current.favourites[0].name).toBe('Slouchy Beanie');
  });

  it('does nothing when a bare id is toggled on and the item is not present', () => {
    const { result } = renderHook(() => useFavourites());
    // Pass a raw id string — cannot add, so nothing should change
    act(() => result.current.toggleFavourite('pat-99'));
    expect(result.current.favourites).toHaveLength(0);
  });

  it('removes by bare id when the item is already favourited', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite(item()));
    act(() => result.current.toggleFavourite('pat-1'));
    expect(result.current.favourites).toHaveLength(0);
  });
});

describe('useFavourites – isFavourite', () => {
  it('returns false when the item has not been added', () => {
    const { result } = renderHook(() => useFavourites());
    expect(result.current.isFavourite('pat-1')).toBe(false);
  });

  it('returns true after the item is added', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite(item()));
    expect(result.current.isFavourite('pat-1')).toBe(true);
  });

  it('returns false after the item is removed', () => {
    const { result } = renderHook(() => useFavourites());
    act(() => result.current.toggleFavourite(item()));
    act(() => result.current.toggleFavourite(item()));
    expect(result.current.isFavourite('pat-1')).toBe(false);
  });
});
