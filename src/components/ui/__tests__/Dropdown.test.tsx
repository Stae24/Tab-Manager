import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { Dropdown } from '../Dropdown';

const options = [
  { value: 'one', label: 'Option One' },
  { value: 'two', label: 'Option Two' },
  { value: 'three', label: 'Option Three' },
];

describe('Dropdown', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('renders the label and selected option', () => {
    render(<Dropdown label="Pick one" value="two" onChange={vi.fn()} options={options} />);

    expect(screen.getByText('Pick one')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Pick one' });
    expect(button).toHaveTextContent('Option Two');
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the listbox and selects an option with the mouse', async () => {
    const onChange = vi.fn();
    render(<Dropdown label="Pick one" value="one" onChange={onChange} options={options} />);

    await userEvent.click(screen.getByRole('button', { name: 'Pick one' }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('option', { name: 'Option Three' }));

    expect(onChange).toHaveBeenCalledWith('three');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('supports keyboard navigation and selection', () => {
    const onChange = vi.fn();
    render(<Dropdown label="Pick one" value="one" onChange={onChange} options={options} />);
    const button = screen.getByRole('button', { name: 'Pick one' });

    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.keyDown(button, { key: 'ArrowDown' });
    fireEvent.keyDown(button, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('two');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('wraps keyboard navigation with ArrowUp', () => {
    const onChange = vi.fn();
    render(<Dropdown label="Pick one" value="one" onChange={onChange} options={options} />);
    const button = screen.getByRole('button', { name: 'Pick one' });

    fireEvent.keyDown(button, { key: 'ArrowUp' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(button, { key: 'ArrowUp' });
    fireEvent.keyDown(button, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('three');
  });

  it('closes on Escape and returns focus to the button', () => {
    render(<Dropdown label="Pick one" value="one" onChange={vi.fn()} options={options} />);
    const button = screen.getByRole('button', { name: 'Pick one' });

    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.keyDown(button, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('closes when clicking outside', async () => {
    render(
      <div>
        <button>Outside</button>
        <Dropdown label="Pick one" value="one" onChange={vi.fn()} options={options} />
      </div>
    );

    await userEvent.click(screen.getByRole('button', { name: 'Pick one' }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('does not open when disabled', async () => {
    render(<Dropdown label="Pick one" value="one" onChange={vi.fn()} options={options} disabled />);
    const button = screen.getByRole('button', { name: 'Pick one' });

    await userEvent.click(button);
    fireEvent.keyDown(button, { key: 'ArrowDown' });

    expect(button).toBeDisabled();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('scrolls into view when highlighted', () => {
    const scrollSpy = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<Dropdown label="Pick one" value="one" onChange={vi.fn()} options={options} highlighted />);

    expect(scrollSpy).toHaveBeenCalled();
  });
});
