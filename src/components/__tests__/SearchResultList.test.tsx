import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { Virtualizer } from '@tanstack/react-virtual';

import { SearchResultList } from '../SearchResultList';
import type { Tab } from '../../types/index';

vi.mock('../TabCard', () => ({
  TabCard: ({ tab, onClick }: { tab: Tab; onClick: () => void }) => (
    <button data-testid={`tab-${tab.id}`} onClick={onClick}>{tab.title}</button>
  ),
}));

const tab = {
  id: 'live-tab-1',
  title: 'Example Tab',
  url: 'https://example.com',
  favicon: '',
  active: false,
  discarded: false,
  windowId: 1,
  index: 0,
  groupId: -1,
  muted: false,
  pinned: false,
  audible: false,
} as Tab;

function createVirtualizer(items = [{ key: 0, index: 0, start: 0 }]) {
  return {
    getTotalSize: () => 40,
    getVirtualItems: () => items,
    measureElement: () => undefined,
  } as unknown as Virtualizer<HTMLDivElement, Element>;
}

function renderList(overrides: Partial<React.ComponentProps<typeof SearchResultList>> = {}) {
  const props: React.ComponentProps<typeof SearchResultList> = {
    isSearching: false,
    displayTabs: [tab],
    searchQuery: '',
    searchVirtualizer: createVirtualizer(),
    handleTabClick: vi.fn(),
    saveToVault: vi.fn(),
    isCreatingIsland: false,
    creatingTabId: null,
    ...overrides,
  };
  return { ...render(<SearchResultList {...props} />), props };
}

describe('SearchResultList', () => {
  it('shows a loading state while searching', () => {
    renderList({ isSearching: true });
    expect(screen.getByText('Searching...')).toBeInTheDocument();
  });

  it('shows empty state with the query', () => {
    renderList({ displayTabs: [], searchQuery: 'missing' });
    expect(screen.getByText(/No tabs found/)).toBeInTheDocument();
    expect(screen.getByText(/missing/)).toBeInTheDocument();
  });

  it('renders rows and forwards click', async () => {
    const { props } = renderList();
    await userEvent.click(screen.getByTestId('tab-live-tab-1'));
    expect(props.handleTabClick).toHaveBeenCalledWith('live-tab-1');
  });

  it('skips virtual rows without a matching tab', () => {
    renderList({
      displayTabs: [],
      searchVirtualizer: createVirtualizer([{ key: 0, index: 5, start: 0 }]),
    });
    // No matching tab means the list renders no rows instead of crashing.
    expect(screen.queryByTestId(/^tab-/)).not.toBeInTheDocument();
  });
});
