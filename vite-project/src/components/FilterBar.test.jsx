import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import FilterBar from './FilterBar';

const defaultProps = () => ({
  search: '',
  onSearchChange: vi.fn(),
  difficulty: 'All',
  onDifficultyChange: vi.fn(),
  category: 'All',
  onCategoryChange: vi.fn(),
  yarnWeight: 'All',
  onYarnWeightChange: vi.fn(),
  price: 'All',
  onPriceChange: vi.fn(),
  sort: 'popular',
  onSortChange: vi.fn(),
  options: {
    difficulties: ['All', 'Beginner', 'Intermediate', 'Advanced'],
    categories: ['All', 'Scarves', 'Hats', 'Socks'],
    yarnWeights: ['All', 'Lace', 'DK', 'Bulky'],
    prices: ['All', 'Free', 'Paid'],
  },
  resultCount: 12,
  showFilters: false,
  onToggleFilters: vi.fn(),
});

describe('FilterBar – search', () => {
  it('calls onSearchChange with the typed value', async () => {
    const user = userEvent.setup();
    const props = defaultProps();
    render(<FilterBar {...props} />);
    await user.type(screen.getByPlaceholderText(/search patterns/i), 'hat');
    expect(props.onSearchChange).toHaveBeenCalledWith('h');
  });

  it('shows a clear button when search has a value and calls onSearchChange with empty string', async () => {
    const user = userEvent.setup();
    const props = { ...defaultProps(), search: 'hat' };
    render(<FilterBar {...props} />);
    const clearBtn = screen.getByRole('button', { name: /clear search/i });
    expect(clearBtn).toBeInTheDocument();
    await user.click(clearBtn);
    expect(props.onSearchChange).toHaveBeenCalledWith('');
  });

  it('does not show a clear button when search is empty', () => {
    render(<FilterBar {...defaultProps()} />);
    expect(screen.queryByRole('button', { name: /clear search/i })).not.toBeInTheDocument();
  });
});

describe('FilterBar – filter panel toggle', () => {
  it('calls onToggleFilters when the Filters button is clicked', async () => {
    const user = userEvent.setup();
    const props = defaultProps();
    render(<FilterBar {...props} />);
    await user.click(screen.getByRole('button', { name: /^filters$/i }));
    expect(props.onToggleFilters).toHaveBeenCalledTimes(1);
  });

  it('renders filter selects when showFilters is true', () => {
    render(<FilterBar {...defaultProps()} showFilters={true} />);
    expect(screen.getByText('Difficulty')).toBeInTheDocument();
    expect(screen.getByText('Category')).toBeInTheDocument();
  });

  it('hides filter selects when showFilters is false', () => {
    render(<FilterBar {...defaultProps()} showFilters={false} />);
    expect(screen.queryByText('Difficulty')).not.toBeInTheDocument();
  });
});

describe('FilterBar – active filters indicator and clear', () => {
  it('shows no active-filter dot when all filters are "All"', () => {
    render(<FilterBar {...defaultProps()} />);
    expect(document.querySelector('.filter-bar__dot')).not.toBeInTheDocument();
  });

  it('shows the active-filter dot when a filter is not "All"', () => {
    render(<FilterBar {...defaultProps()} difficulty="Beginner" />);
    expect(document.querySelector('.filter-bar__dot')).toBeInTheDocument();
  });

  it('shows the "Clear filters" button when a filter is active', () => {
    render(<FilterBar {...defaultProps()} category="Hats" />);
    expect(screen.getByRole('button', { name: /clear filters/i })).toBeInTheDocument();
  });

  it('calls all reset handlers with "All" when Clear filters is clicked', async () => {
    const user = userEvent.setup();
    const props = { ...defaultProps(), difficulty: 'Beginner' };
    render(<FilterBar {...props} />);
    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(props.onDifficultyChange).toHaveBeenCalledWith('All');
    expect(props.onCategoryChange).toHaveBeenCalledWith('All');
    expect(props.onYarnWeightChange).toHaveBeenCalledWith('All');
    expect(props.onPriceChange).toHaveBeenCalledWith('All');
  });
});

describe('FilterBar – sort buttons', () => {
  it('renders all four sort options', () => {
    render(<FilterBar {...defaultProps()} />);
    expect(screen.getByRole('button', { name: /most popular/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /newest/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /highest rated/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /a–z/i })).toBeInTheDocument();
  });

  it('marks the active sort with the active CSS class', () => {
    render(<FilterBar {...defaultProps()} sort="newest" />);
    const newestBtn = screen.getByRole('button', { name: /newest/i });
    expect(newestBtn).toHaveClass('filter-bar__sort--active');
  });

  it('calls onSortChange with the correct value when a sort button is clicked', async () => {
    const user = userEvent.setup();
    const props = defaultProps();
    render(<FilterBar {...props} />);
    await user.click(screen.getByRole('button', { name: /highest rated/i }));
    expect(props.onSortChange).toHaveBeenCalledWith('rating');
  });

  it('does not mark any other sort button as active when "newest" is selected', () => {
    render(<FilterBar {...defaultProps()} sort="newest" />);
    const popularBtn = screen.getByRole('button', { name: /most popular/i });
    expect(popularBtn).not.toHaveClass('filter-bar__sort--active');
  });
});

describe('FilterBar – result count', () => {
  it('displays the result count', () => {
    render(<FilterBar {...defaultProps()} resultCount={7} />);
    expect(screen.getByText(/7 patterns/i)).toBeInTheDocument();
  });

  it('uses singular "pattern" when count is 1', () => {
    render(<FilterBar {...defaultProps()} resultCount={1} />);
    expect(screen.getByText(/1 pattern$/i)).toBeInTheDocument();
  });
});

describe('FilterBar – filter select interaction', () => {
  it('calls onDifficultyChange when the Difficulty select changes', async () => {
    const user = userEvent.setup();
    const props = { ...defaultProps(), showFilters: true };
    render(<FilterBar {...props} />);
    await user.selectOptions(screen.getByLabelText(/difficulty/i), 'Beginner');
    expect(props.onDifficultyChange).toHaveBeenCalledWith('Beginner');
  });

  it('calls onCategoryChange when the Category select changes', async () => {
    const user = userEvent.setup();
    const props = { ...defaultProps(), showFilters: true };
    render(<FilterBar {...props} />);
    await user.selectOptions(screen.getByLabelText(/category/i), 'Hats');
    expect(props.onCategoryChange).toHaveBeenCalledWith('Hats');
  });
});
