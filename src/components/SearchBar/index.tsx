import React, { useState, useRef, useEffect, useCallback, useMemo, forwardRef } from 'react';
import { Search, X, Play, HelpCircle } from 'lucide-react';
import { cn } from '../../utils/cn';
import { parseQuery } from '../../search/parser';
import { BANG_REGISTRY, COMMAND_REGISTRY, getAllBangNames, getAllCommandNames } from '../../search/bangRegistry';
import type { ParsedQuery, AutocompleteSuggestion } from '../../search/types';
import {
  SEARCH_BAR_BUTTON_GAP_DEFAULT,
  SEARCH_BAR_SCOPE_GAP_DEFAULT,
  SEARCH_BAR_PADDING_X_DEFAULT,
  SEARCH_BAR_PADDING_Y_DEFAULT,
  SEARCH_BAR_INNER_GAP_DEFAULT,
  SEARCH_BAR_MIN_WIDTH_DEFAULT,
  SEARCH_BAR_FONT_SIZE_DEFAULT,
  SEARCH_BAR_ICON_SIZE_DEFAULT,
} from '../../constants';

interface SearchBarProps {
  query: string;
  onQueryChange: (query: string) => void;
  scope: 'current' | 'all';
  onScopeChange: (scope: 'current' | 'all') => void;
  onExecute: () => void;
  onHelp: () => void;
  resultCount?: number;
  isSearching?: boolean;
  className?: string;
  compact?: boolean;
  showDebugOverlays?: boolean;
  searchBarButtonGap?: number;
  searchBarScopeGap?: number;
  searchBarPaddingX?: number;
  searchBarPaddingY?: number;
  searchBarInnerGap?: number;
  searchBarMinWidth?: number;
  searchBarFontSize?: number;
  searchBarIconSize?: number;
}

const buildAutocompleteSuggestions = (input: string, cursorPos: number): AutocompleteSuggestion[] => {
  const suggestions: AutocompleteSuggestion[] = [];
  const beforeCursor = input.slice(0, cursorPos);
  const bangMatch = beforeCursor.match(/!([a-zA-Z]*)$/);
  const cmdMatch = beforeCursor.match(/\/([a-zA-Z]*)$/);

  if (bangMatch && beforeCursor.endsWith(bangMatch[0])) {
    const partial = bangMatch[1].toLowerCase();
    const bangNames = getAllBangNames();

    for (const name of bangNames) {
      if (name.toLowerCase().startsWith(partial)) {
        const def = BANG_REGISTRY[name as keyof typeof BANG_REGISTRY];
        if (def) {
          suggestions.push({
            type: 'bang',
            value: name,
            display: `!${name}`,
            description: def.description,
            short: def.short,
          });
        }
      }
    }
  }

  if (cmdMatch) {
    const partial = cmdMatch[1].toLowerCase();
    const cmdNames = getAllCommandNames();

    for (const name of cmdNames) {
      if (name.toLowerCase().startsWith(partial)) {
        const def = COMMAND_REGISTRY[name as keyof typeof COMMAND_REGISTRY];
        if (def) {
          suggestions.push({
            type: 'command',
            value: name,
            display: `/${name}`,
            description: def.description,
            short: def.short,
          });
        }
      }
    }
  }

  return suggestions.slice(0, 6);
};

export const SearchBar = forwardRef<HTMLInputElement, SearchBarProps>((
  {
    query,
    onQueryChange,
    scope,
    onScopeChange,
    onExecute,
    onHelp,
    resultCount = 0,
    isSearching = false,
    className,
    compact = false,
    showDebugOverlays,
    searchBarButtonGap,
    searchBarScopeGap,
    searchBarPaddingX,
    searchBarPaddingY,
    searchBarInnerGap,
    searchBarMinWidth,
    searchBarFontSize,
    searchBarIconSize,
  },
  forwardedRef
) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const blurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [parsedQuery, setParsedQuery] = useState<ParsedQuery | null>(null);
  const [cursorPos, setCursorPos] = useState<number>(0);
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    return () => {
      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (forwardedRef) {
      if (typeof forwardedRef === 'function') {
        forwardedRef(inputRef.current);
      } else {
        forwardedRef.current = inputRef.current;
      }
    }
  }, [forwardedRef]);

  const suggestions = useMemo(() => {
    return buildAutocompleteSuggestions(query, cursorPos);
  }, [query, cursorPos]);

  const hasCommands = useMemo(() => parsedQuery ? parsedQuery.commands.length > 0 : false, [parsedQuery]);

  useEffect(() => {
    setParsedQuery(parseQuery(query));
  }, [query]);

  useEffect(() => {
    setSelectedIndex(0);
    setShowAutocomplete(suggestions.length > 0);
  }, [suggestions]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Tab' && suggestions.length > 0) {
        e.preventDefault();
        const selected = suggestions[selectedIndex];
        if (selected) {
          const lastBang = query.match(/!([a-zA-Z]*)$/);
          const lastCmd = query.match(/\/([a-zA-Z]*)$/);
          let newQuery = query;

          if (lastBang) {
            newQuery = query.slice(0, -lastBang[0].length) + selected.display + ' ';
          } else if (lastCmd) {
            newQuery = query.slice(0, -lastCmd[0].length) + selected.display + ' ';
          }

          onQueryChange(newQuery);
          setShowAutocomplete(false);
        }
      } else if (e.key === 'ArrowDown' && suggestions.length > 0) {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % suggestions.length);
      } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
      } else if (e.key === 'Enter') {
        if (hasCommands) {
          onExecute();
        }
      } else if (e.key === 'Escape') {
        if (showAutocomplete) {
          setShowAutocomplete(false);
        } else if (query) {
          onQueryChange('');
        }
      }
    },
    [suggestions, selectedIndex, query, hasCommands, showAutocomplete, onExecute, onQueryChange]
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onQueryChange(e.target.value);
      setCursorPos(e.target.selectionStart ?? e.target.value.length);
    },
    [onQueryChange]
  );

  const handleKeyUp = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    setCursorPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
  }, []);

  const handleClick = useCallback((e: React.MouseEvent<HTMLInputElement>) => {
    setCursorPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
  }, []);

  const handleFocus = useCallback(() => {
    setIsActive(true);
    if (suggestions.length > 0) {
      setShowAutocomplete(true);
    }
  }, [suggestions]);

  const handleBlur = useCallback(() => {
    if (blurTimeoutRef.current) {
      clearTimeout(blurTimeoutRef.current);
    }
    blurTimeoutRef.current = setTimeout(() => {
      setShowAutocomplete(false);
      setIsActive(false);
    }, 150);
  }, []);

  const handleClear = useCallback(() => {
    onQueryChange('');
    inputRef.current?.focus();
  }, [onQueryChange]);

  const buttonGap = searchBarButtonGap ?? SEARCH_BAR_BUTTON_GAP_DEFAULT;
  const scopeGap = searchBarScopeGap ?? SEARCH_BAR_SCOPE_GAP_DEFAULT;
  const paddingX = compact ? 0 : (searchBarPaddingX ?? SEARCH_BAR_PADDING_X_DEFAULT);
  const paddingY = searchBarPaddingY ?? SEARCH_BAR_PADDING_Y_DEFAULT;
  const innerGap = searchBarInnerGap ?? SEARCH_BAR_INNER_GAP_DEFAULT;
  const minWidth = searchBarMinWidth ?? SEARCH_BAR_MIN_WIDTH_DEFAULT;
  const fontSize = searchBarFontSize ?? SEARCH_BAR_FONT_SIZE_DEFAULT;
  const iconSize = searchBarIconSize ?? SEARCH_BAR_ICON_SIZE_DEFAULT;

  return (
    <div
      className={cn('relative flex items-center w-full flex-1', showDebugOverlays && 'border-2 border-green-500', className)}
      style={{ gap: buttonGap }}
    >
      <div
        className={cn(
          'flex-1 flex items-center rounded-lg border transition-all',
          query
            ? 'border-gx-accent/30 ring-1 ring-gx-accent/10 shadow-[0_0_12px_rgba(127,34,254,0.15)]'
            : 'border-gx-gray/30 hover:border-gx-accent/20'
        )}
        style={{ gap: innerGap, paddingLeft: paddingX, paddingRight: paddingX, paddingTop: paddingY, paddingBottom: paddingY }}
      >
        <Search
          className={cn('transition-colors shrink-0', query ? 'text-gx-accent' : 'text-gx-muted')}
          style={{ width: iconSize, height: iconSize }}
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onClick={handleClick}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder="Search tabs... (try !audio, !frozen, /delete)"
          className={cn(
            'flex-1 bg-transparent outline-none text-gx-text placeholder-gx-muted',
            'transition-all'
          )}
          style={{ fontSize, minWidth }}
        />
        {query && (
          <button
            onClick={handleClear}
            className="p-0.5 rounded hover:bg-gx-hover transition-colors"
            title="Clear search"
          >
            <X className="text-gx-muted hover:text-gx-text" style={{ width: iconSize, height: iconSize }} />
          </button>
        )}
      </div>

      {isActive && (
        <div className="flex items-center text-xs" style={{ gap: scopeGap }}>
          <button
            onClick={() => onScopeChange('current')}
            className={cn(
              'px-2 py-1 rounded transition-colors',
              scope === 'current' ? 'bg-gx-accent/20 text-gx-accent' : 'text-gx-muted hover:text-gx-text'
            )}
          >
            Current
          </button>
          <button
            onClick={() => onScopeChange('all')}
            className={cn(
              'px-2 py-1 rounded transition-colors',
              scope === 'all' ? 'bg-gx-accent/20 text-gx-accent' : 'text-gx-muted hover:text-gx-text'
            )}
          >
            All
          </button>
        </div>
      )}

      {isActive && hasCommands && (
        <button
          onClick={onExecute}
          disabled={isSearching || resultCount === 0}
          className={cn(
            'flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-all',
            resultCount > 0
              ? 'bg-gx-accent text-gx-text hover:bg-gx-accent/80'
              : 'bg-gx-gray/20 text-gx-muted'
          )}
          title={`Execute on ${resultCount} tabs`}
        >
          <Play className="w-3 h-3" />
          <span>{resultCount}</span>
        </button>
      )}

      {isActive && (
        <button
          onClick={onHelp}
          className="p-1.5 rounded hover:bg-gx-hover text-gx-muted hover:text-gx-text transition-colors"
          title="Search help"
        >
          <HelpCircle style={{ width: iconSize, height: iconSize }} />
        </button>
      )}

      {showAutocomplete && suggestions.length > 0 && (
        <div className="absolute top-full left-0 right-20 mt-1 bg-gx-gray border border-gx-border rounded-lg shadow-lg z-50 overflow-hidden">
          {suggestions.map((s, i) => (
            <button
              key={`${s.type}-${s.value}`}
              onClick={() => {
                const lastBang = query.match(/!([a-zA-Z]*)$/);
                const lastCmd = query.match(/\/([a-zA-Z]*)$/);
                let newQuery = query;

                if (lastBang) {
                  newQuery = query.slice(0, -lastBang[0].length) + s.display + ' ';
                } else if (lastCmd) {
                  newQuery = query.slice(0, -lastCmd[0].length) + s.display + ' ';
                }

                onQueryChange(newQuery);
                setShowAutocomplete(false);
                inputRef.current?.focus();
              }}
              className={cn(
                'w-full px-3 py-2 flex items-center justify-between text-left text-sm transition-colors',
                i === selectedIndex ? 'bg-gx-accent/20' : 'hover:bg-gx-hover'
              )}
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-gx-accent">{s.display}</span>
                {s.short && <span className="text-gx-muted text-xs">(!{s.short})</span>}
              </div>
              <span className="text-gx-muted text-xs truncate max-w-[200px]">{s.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
