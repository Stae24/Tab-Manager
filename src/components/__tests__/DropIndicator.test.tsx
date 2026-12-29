import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { DropIndicator } from '../dnd/DropIndicator';

afterEach(() => {
  cleanup();
});

describe('DropIndicator', () => {
  it('renders portaled indicator with target attributes and viewport geometry', () => {
    render(
      <DropIndicator
        target={{ panel: 'live', containerId: 'live-group-4', index: 2 }}
        indicator={{ top: 140, left: 12, width: 300 }}
      />
    );

    const indicator = document.body.querySelector('[data-testid="drop-indicator"]') as HTMLElement;
    expect(indicator).toBeInTheDocument();
    expect(indicator).toHaveAttribute('data-target-panel', 'live');
    expect(indicator).toHaveAttribute('data-target-container', 'live-group-4');
    expect(indicator).toHaveAttribute('data-target-index', '2');
    expect(indicator.style.top).toBe('140px');
    expect(indicator.style.left).toBe('12px');
    expect(indicator.style.width).toBe('300px');
    expect(indicator.className).toContain('fixed');
  });

  it('renders nothing when target or indicator is missing', () => {
    const { rerender } = render(<DropIndicator target={null} indicator={{ top: 10, left: 0, width: 100 }} />);
    expect(document.body.querySelector('[data-testid="drop-indicator"]')).toBeNull();

    rerender(<DropIndicator target={{ panel: 'live', containerId: 'root', index: 0 }} indicator={null} />);
    expect(document.body.querySelector('[data-testid="drop-indicator"]')).toBeNull();
  });

  it('hides the indicator in the create-island zone', () => {
    render(
      <DropIndicator
        target={{ panel: 'live', containerId: 'root', index: 0, zone: 'create-island' }}
        indicator={{ top: 10, left: 0, width: 100 }}
      />
    );
    expect(document.body.querySelector('[data-testid="drop-indicator"]')).toBeNull();
  });

  it('includes the bottom zone marker attribute', () => {
    render(
      <DropIndicator
        target={{ panel: 'vault', containerId: 'root', index: 3, zone: 'bottom' }}
        indicator={{ top: 500, left: 4, width: 200 }}
      />
    );
    const indicator = document.body.querySelector('[data-testid="drop-indicator"]') as HTMLElement;
    expect(indicator).toHaveAttribute('data-target-zone', 'bottom');
    expect(indicator).toHaveAttribute('data-target-panel', 'vault');
    expect(indicator).toHaveAttribute('data-target-index', '3');
  });
});
