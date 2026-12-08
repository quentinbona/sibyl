// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./useFeed', () => ({
  useFeed: () => ({ data: null, status: 'Connecting' }),
}));

import { App } from './App';

describe('application status and planned navigation', () => {
  afterEach(cleanup);

  it('keeps the project status visible and labels History as planned', () => {
    render(<App />);

    expect(screen.getByText('In Progress')).toBeTruthy();
    const historyButton = screen.getByRole('button', { name: /^History/ });
    expect(historyButton.textContent).toContain('Planned');

    fireEvent.click(historyButton);
    expect(screen.getByRole('heading', { name: 'Timeline' })).toBeTruthy();
  });
});
