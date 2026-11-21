// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../components/CountryProfilePanel', () => ({
  CountryProfilePanel: ({ name }: { name: string }) => <p>Profile selected: {name}</p>,
}));

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Countries } from './Countries';

describe('Countries', () => {
  afterEach(cleanup);

  it('selects only a bundled boundary feature before loading its profile', () => {
    render(<Countries />);
    const selector = screen.getByLabelText('Select a mapped country or territory');
    expect(screen.getByText('Full diplomatic histories and additional country indicators are not yet implemented.'))
      .toBeTruthy();

    fireEvent.change(selector, { target: { value: 'United States of America' } });

    expect(screen.getByText('Profile selected: United States of America')).toBeTruthy();
    expect(screen.queryByText('Full diplomatic histories and additional country indicators are not yet implemented.'))
      .toBeNull();
  });
});
