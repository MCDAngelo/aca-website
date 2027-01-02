import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PrivacyPage from '../pages/PrivacyPage';

it('explains what happens to Google account data', () => {
  render(
    <MemoryRouter>
      <PrivacyPage />
    </MemoryRouter>
  );

  expect(screen.getByText(/only to sign you in and show who you are/i)).toBeInTheDocument();
  expect(screen.getByText('Last Updated: January 2, 2027')).toBeInTheDocument();
});
