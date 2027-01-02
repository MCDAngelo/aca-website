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
const scrollIntoView = jest.fn();

beforeEach(() => {
  // jsdom has no scrollIntoView
  window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
  scrollIntoView.mockReset();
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

it('hides the choices on phones while closed', () => {
  renderPanel();
  // The wrapper around the fieldsets
  const choices = screen.getByRole('group', { name: 'Year' }).parentElement;
  expect(choices).toHaveClass('hidden', 'md:block');
  fireEvent.click(screen.getByRole('button', { name: 'Filters (1)' }));
  expect(choices).not.toHaveClass('hidden');
  expect(choices).not.toHaveClass('md:block');
});

it('keeps the button in reach while open, and scrolls back to it on closing', () => {
  renderPanel();
  const toggle = screen.getByRole('button', { name: 'Filters (1)' });
  expect(toggle).not.toHaveClass('sticky');
  expect(scrollIntoView).not.toHaveBeenCalled();

  toggle.focus();
  fireEvent.click(toggle);
  expect(toggle).toHaveClass('sticky', 'top-0', 'z-10', 'bg-library-cream', 'md:hidden');
  expect(scrollIntoView).not.toHaveBeenCalled();

  const choices = screen.getByRole('group', { name: 'Year' }).parentElement;
  let collapsedWhenScrolled = false;
  scrollIntoView.mockImplementation(() => {
    collapsedWhenScrolled = !!choices?.classList.contains('hidden');
  });
  fireEvent.click(toggle);
  expect(scrollIntoView).toHaveBeenCalledTimes(1);
  expect(scrollIntoView.mock.instances[0]).toBe(toggle.parentElement);
  expect(collapsedWhenScrolled).toBe(true);
  expect(toggle).toHaveFocus();
});

it('dims a choice with no picks but keeps its count readable', () => {
  renderPanel();
  expect(screen.getByText('0')).toHaveClass('text-library-brown');
  expect(screen.getByText('3')).toHaveClass('text-library-saddle');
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
