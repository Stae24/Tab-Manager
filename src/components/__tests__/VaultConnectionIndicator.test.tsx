import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';

import { VaultConnectionMarker, VaultConnectionBorder } from '../VaultConnectionIndicator';

describe('VaultConnectionMarker', () => {
  it('renders nothing without state or with style off', () => {
    const { container, rerender } = render(
      <VaultConnectionMarker state={null} style="icon" color="#00ff00" />
    );
    expect(container.firstChild).toBeNull();

    rerender(<VaultConnectionMarker state="in-vault" style="off" color="#00ff00" />);
    expect(container.firstChild).toBeNull();
  });

  it('renders icon marker with label and status', () => {
    render(<VaultConnectionMarker state="in-vault" style="icon" color="#00ff00" />);
    const marker = screen.getByRole('img', { name: 'Saved in vault' });
    expect(marker).toHaveAttribute('data-testid', 'vault-connection-icon');
    expect(marker).toHaveAttribute('data-status', 'in-vault');
  });

  it('renders dot marker for open-live state', () => {
    render(<VaultConnectionMarker state="open-live" style="dot" color="red" />);
    const marker = screen.getByRole('img', { name: 'Open in a tab' });
    expect(marker).toHaveAttribute('data-testid', 'vault-connection-dot');
    expect(marker).toHaveAttribute('data-status', 'open-live');
  });
});

describe('VaultConnectionBorder', () => {
  it('renders nothing without state or with a non-border style', () => {
    const { container, rerender } = render(
      <VaultConnectionBorder state={null} style="border" color="red" width={2} />
    );
    expect(container.firstChild).toBeNull();

    rerender(<VaultConnectionBorder state="in-vault" style="dot" color="red" width={2} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders border with sanitized width and color', () => {
    render(<VaultConnectionBorder state="open-live" style="border" color="#ff0000" width={2} />);
    const border = screen.getByTestId('vault-connection-border');
    expect(border).toHaveAttribute('data-status', 'open-live');
    expect(border).toHaveStyle({ borderColor: '#ff0000' });
  });
});
