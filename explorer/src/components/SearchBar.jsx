import React, { useState, useCallback, useEffect, useRef } from 'react';

import { useLocale } from '../i18n/locale';
import { pathOf } from '../workspace/graph';
import { searchNodes } from '../workspace/search';
import { IconClass, IconClose, IconEntry, IconFunction, IconSearch } from './icons';

const SearchBar = ({ allNodes, onSelectNode }) => {
  const { t } = useLocale();
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const inputRef = useRef(null);
  const containerRef = useRef(null);

  // Keyboard shortcut: Ctrl+K or /
  useEffect(() => {
    const handler = (e) => {
      if (e.defaultPrevented || document.querySelector('dialog[open]') || e.target?.isContentEditable) return;
      if (
        ((e.ctrlKey || e.metaKey) && e.key === 'k') ||
        (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName))
      ) {
        e.preventDefault();
        inputRef.current?.focus();
        // Select any existing text so new typing replaces it instead of appending
        inputRef.current?.select();
        setIsOpen(true);
      }
      if (e.key === 'Escape') {
        setIsOpen(false);
        setQuery('');
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (isOpen)
      containerRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [highlightIdx, isOpen]);

  // Click outside to close
  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const results = React.useMemo(() => searchNodes(allNodes, query, 8), [query, allNodes]);

  const handleSelect = useCallback(
    (node) => {
      onSelectNode(node);
      setIsOpen(false);
      setQuery('');
      inputRef.current?.blur();
    },
    [onSelectNode],
  );

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, Math.min(i + 1, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[highlightIdx]) {
      handleSelect(results[highlightIdx]);
    }
  };

  const typeIcon = (node) => {
    if (node.data?.entry_point) return IconEntry;
    if (node.data?.type === 'class') return IconClass;
    return IconFunction;
  };

  const listboxId = 'search-results-listbox';

  return (
    <div className="search-bar" ref={containerRef}>
      <div className="search-input-wrapper">
        <label
          htmlFor="search-input"
          style={{
            position: 'absolute',
            width: '1px',
            height: '1px',
            padding: '0',
            margin: '-1px',
            overflow: 'hidden',
            clip: 'rect(0, 0, 0, 0)',
            whiteSpace: 'nowrap',
            border: '0',
          }}
        >
          {t('Search nodes (Ctrl+K)', 'Düğüm ara (Ctrl+K)')}
        </label>
        <IconSearch className="search-icon" size={14} />
        <input
          id="search-input"
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen && results.length > 0}
          aria-controls={isOpen && results.length ? listboxId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            isOpen && results[highlightIdx] ? `search-result-${highlightIdx}` : undefined
          }
          className="search-input"
          placeholder={t('Search nodes or file:line', 'Düğüm veya dosya:satır')}
          aria-label={t('Search nodes (Press Ctrl+K)', 'Düğüm ara (Ctrl+K)')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
            setHighlightIdx(0);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
        />
        {!query && (
          <kbd
            className="ghost-choice-kbd"
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: '10px',
              pointerEvents: 'none',
              background: 'var(--bg-panel)',
            }}
          >
            Ctrl+K
          </kbd>
        )}
        {query && (
          <button
            className="search-clear"
            onClick={() => {
              setQuery('');
              setIsOpen(false);
            }}
            title={t('Clear Search', 'Aramayı temizle')}
            aria-label={t('Clear Search', 'Aramayı temizle')}
          >
            <IconClose size={13} />
          </button>
        )}
      </div>

      {isOpen && results.length > 0 && (
        <div id={listboxId} role="listbox" className="search-results">
          {results.map((node, idx) => {
            const ResultIcon = typeIcon(node);
            const location = [pathOf(node), node.data.lineno].filter(Boolean).join(':');
            const labelText = location
              ? `${node.data?.label || node.id} ${t('in', '·')} ${location}`
              : node.data?.label || node.id;

            return (
              <button
                key={node.id}
                id={`search-result-${idx}`}
                role="option"
                tabIndex={-1}
                aria-selected={idx === highlightIdx}
                aria-label={labelText}
                className={`search-result-item ${idx === highlightIdx ? 'highlighted' : ''}`}
                onClick={() => handleSelect(node)}
                onMouseEnter={() => setHighlightIdx(idx)}
              >
                <ResultIcon className="search-result-icon" size={15} />
                <div className="search-result-text">
                  <span className="search-result-label" title={node.data?.label || node.id}>
                    {node.data?.label || node.id}
                  </span>
                  {node.data?.file && (
                    <span className="search-result-file" title={location}>
                      {location}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {isOpen && query.trim() && results.length === 0 && (
        <div className="search-results">
          <div className="search-no-results">{t('No matching nodes found', 'Eşleşen düğüm bulunamadı')}</div>
        </div>
      )}
    </div>
  );
};

// PERFORMANCE OPTIMIZATION (Bolt):
// Wrap SearchBar in React.memo() to prevent O(N) fuzzy search evaluations
// or re-renders during rapid simulation state changes in the App.
export default React.memo(SearchBar);
