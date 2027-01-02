import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { FilterPanel, FilterPills } from '../components/RecommendationFilters';
import { FilterOptions } from '../utils/recommendationFilters';

const options: FilterOptions = {
  years: [
    { value: '2026', label: '2026', note: 'not released', count: 0, selected: false },
    { value: '2025', label: '2025', count: 3, selected: true },
  ],
  types: [{ value: 'book', label: 'Books', count: 2, selected: false }],
  people: [],
};

const nothingTicked: FilterOptions = {
  ...options,
  years: options.years.map((option) => ({ ...option, selected: false })),
};

const onToggle = jest.fn();
const onClear = jest.fn();

beforeEach(() => {
  onToggle.mockClear();
  onClear.mockClear();
});

const renderPanel = () =>
  render(<FilterPanel options={options} resultCount={3} onToggle={onToggle} />);

const renderPills = (shown: FilterOptions = options) =>
  render(
    <FilterPills options={shown} resultCount={3} onToggle={onToggle} onClear={onClear} />
  );

it('lists labelled choices and reports ticks', () => {
  renderPanel();
  expect(screen.getByRole('group', { name: 'Year' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: '2025, 3 picks' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '2026 (not released), 0 picks' })).toBeEnabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Books, 2 picks' }));
  expect(onToggle).toHaveBeenCalledWith('types', 'book');
});

it('opens and closes on phones', () => {
  renderPanel();
  const toggle = screen.getByRole('button', { name: 'Filters (1)' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  expect(screen.getByRole('button', { name: 'Show 3 picks' })).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

it('removes one filter or all of them', () => {
  renderPills();
  expect(screen.getByText('3 picks')).toHaveAttribute('aria-live', 'polite');
  fireEvent.click(screen.getByRole('button', { name: 'Remove filter 2025' }));
  expect(onToggle).toHaveBeenCalledWith('years', '2025');
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  expect(onClear).toHaveBeenCalled();
});

it('has no "Clear all" when nothing is ticked', () => {
  renderPills(nothingTicked);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
