import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { ColorPalette } from '../ColorPalette';

describe('ColorPalette', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('does not highlight the wrapper by default', () => {
    render(<ColorPalette value="#7f22fe" onChange={vi.fn()} label="Accent" />);

    expect(screen.getByText('Accent').closest('div')).not.toHaveClass('ring-2');
  });

  it('highlights the wrapper and scrolls into view when highlighted', () => {
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<ColorPalette value="#7f22fe" onChange={vi.fn()} label="Accent" highlighted />);

    expect(screen.getByText('Accent').closest('div')).toHaveClass('ring-2');
    expect(scrollSpy).toHaveBeenCalled();
  });
});
