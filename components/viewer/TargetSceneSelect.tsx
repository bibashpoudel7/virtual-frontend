'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Search, ChevronDown, Check, X, Loader2, Image as ImageIcon } from 'lucide-react';
import { Scene } from '@/types/tour';
import { getSceneThumbnail } from '@/lib/scene-thumbnail';

interface TargetSceneSelectProps {
  scenes: Scene[];
  value: string;
  onChange: (sceneId: string) => void;
  excludeSceneId?: string;
  currentPage: number;
  totalPages: number;
  totalScenes?: number;
  onPageChange: (page: number) => void;
  loadingMore?: boolean;
  placeholder?: string;
}

export default function TargetSceneSelect({
  scenes,
  value,
  onChange,
  excludeSceneId,
  currentPage,
  totalPages,
  totalScenes,
  onPageChange,
  loadingMore = false,
  placeholder = 'Select a scene...',
}: TargetSceneSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [isSentinelVisible, setIsSentinelVisible] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onPageChangeRef = useRef(onPageChange);
  const lastRequestedPageRef = useRef<number>(0);

  onPageChangeRef.current = onPageChange;

  const hasMore = currentPage < totalPages;
  const trimmedQuery = searchQuery.trim().toLowerCase();

  const availableScenes = useMemo(
    () => scenes.filter((s) => s.id !== excludeSceneId),
    [scenes, excludeSceneId]
  );

  const filteredScenes = useMemo(() => {
    if (!trimmedQuery) return availableScenes;
    return availableScenes.filter((s) =>
      (s.name || '').toLowerCase().includes(trimmedQuery)
    );
  }, [availableScenes, trimmedQuery]);

  const selectedScene = useMemo(
    () => scenes.find((s) => s.id === value) || null,
    [scenes, value]
  );

  const totalAvailableCount = useMemo(() => {
    if (!totalScenes || totalScenes <= 0) return undefined;
    const hasExcluded = excludeSceneId && scenes.some((s) => s.id === excludeSceneId);
    return Math.max(availableScenes.length, totalScenes - (hasExcluded ? 1 : 0));
  }, [totalScenes, excludeSceneId, scenes, availableScenes.length]);

  const requestNextPage = useCallback(
    (force = false) => {
      if (!hasMore || loadingMore) return;
      const nextPage = currentPage + 1;
      if (!force && lastRequestedPageRef.current >= nextPage) return;
      lastRequestedPageRef.current = nextPage;
      onPageChangeRef.current(nextPage);
    },
    [hasMore, loadingMore, currentPage]
  );

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [isOpen]);

  // Focus search input and reset scroll/retry state when dropdown opens/closes
  useEffect(() => {
    if (isOpen) {
      lastRequestedPageRef.current = 0;
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 0);
      return () => clearTimeout(timer);
    } else {
      setSearchQuery('');
      setIsSentinelVisible(false);
    }
  }, [isOpen]);

  // Keep highlighted index in bounds when filtered list changes
  useEffect(() => {
    setHighlightedIndex((prev) => {
      if (filteredScenes.length === 0) return 0;
      if (prev >= filteredScenes.length) return filteredScenes.length - 1;
      return prev;
    });
  }, [filteredScenes.length]);

  // Observe sentinel at the bottom of the dropdown scroll list for auto-scroll pagination
  useEffect(() => {
    if (!isOpen || !hasMore) {
      setIsSentinelVisible(false);
      return;
    }

    const root = listRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setIsSentinelVisible(Boolean(entry?.isIntersecting));
      },
      {
        root,
        rootMargin: '60px',
        threshold: 0,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isOpen, hasMore, filteredScenes.length]);

  // Auto-load next page when scrolling near bottom OR while actively searching unloaded pages
  useEffect(() => {
    if (!isOpen || !hasMore || loadingMore) return;
    if (isSentinelVisible || trimmedQuery.length > 0) {
      requestNextPage();
    }
  }, [isOpen, hasMore, loadingMore, isSentinelVisible, trimmedQuery, requestNextPage]);

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - scrollTop <= clientHeight + 60) {
      requestNextPage();
    }
  };

  const handleSelect = (sceneId: string) => {
    onChange(sceneId);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.min(prev + 1, Math.max(0, filteredScenes.length - 1));
        const optionEl = listRef.current?.querySelector(`[data-option-index="${next}"]`);
        optionEl?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.max(prev - 1, 0);
        const optionEl = listRef.current?.querySelector(`[data-option-index="${next}"]`);
        optionEl?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filteredScenes[highlightedIndex];
      if (chosen) {
        handleSelect(chosen.id);
      }
    }
  };

  const selectedThumb = selectedScene ? getSceneThumbnail(selectedScene) : undefined;

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      {/* Trigger button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full px-3 py-2 border rounded-lg text-left flex items-center justify-between gap-2 bg-white transition-colors cursor-pointer ${
          isOpen
            ? 'border-blue-500 ring-2 ring-blue-100'
            : 'border-gray-300 hover:border-gray-400'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {selectedScene ? (
            <>
              <div className="w-8 h-6 rounded bg-gray-100 overflow-hidden flex-shrink-0 flex items-center justify-center">
                {selectedThumb ? (
                  <img
                    src={selectedThumb}
                    alt={selectedScene.name}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-gray-400" />
                )}
              </div>
              <span className="text-sm text-gray-900 font-medium truncate">
                {selectedScene.name}
              </span>
            </>
          ) : (
            <span className="text-sm text-gray-500 truncate">{placeholder}</span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-gray-500 flex-shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Dropdown Popover */}
      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-gray-200 rounded-lg shadow-xl z-[120] overflow-hidden">
          {/* Search Input */}
          <div className="p-2 border-b border-gray-100 bg-gray-50/70">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                placeholder="Search scenes..."
                className="w-full pl-8 pr-8 py-1.5 text-sm bg-white border border-gray-300 rounded-md text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setHighlightedIndex(0);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Options List */}
          <div
            ref={listRef}
            role="listbox"
            onScroll={handleListScroll}
            className="max-h-56 overflow-y-auto divide-y divide-gray-50"
          >
            {filteredScenes.map((scene, index) => {
              const isSelected = scene.id === value;
              const isHighlighted = index === highlightedIndex;
              const thumb = getSceneThumbnail(scene);

              return (
                <button
                  key={scene.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-option-index={index}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onClick={() => handleSelect(scene.id)}
                  className={`w-full px-3 py-2 text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 text-blue-700'
                      : isHighlighted
                        ? 'bg-gray-100 text-gray-900'
                        : 'text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  <div className="w-10 h-7 rounded bg-gray-100 overflow-hidden flex-shrink-0 flex items-center justify-center border border-gray-200/70">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={scene.name}
                        loading="lazy"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-gray-400" />
                    )}
                  </div>
                  <span className="text-sm font-medium truncate flex-1">{scene.name}</span>
                  {isSelected && <Check className="w-4 h-4 text-blue-600 flex-shrink-0" />}
                </button>
              );
            })}

            {/* Empty / Searching States */}
            {filteredScenes.length === 0 && !loadingMore && !hasMore && (
              <div className="px-4 py-6 text-center text-sm text-gray-500">
                {trimmedQuery
                  ? `No scenes match "${searchQuery.trim()}"`
                  : 'No other scenes available'}
              </div>
            )}

            {/* Auto-scroll sentinel */}
            {hasMore && <div ref={sentinelRef} className="h-1" aria-hidden="true" />}

            {/* Loading indicator */}
            {loadingMore && (
              <div className="py-2.5 px-3 flex items-center justify-center gap-2 text-xs text-blue-600 bg-blue-50/40">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {trimmedQuery
                    ? `Searching all scenes (page ${Math.min(currentPage + 1, totalPages)}/${totalPages})...`
                    : 'Loading more scenes...'}
                </span>
              </div>
            )}
          </div>

          {/* Footer with pagination info & manual fallback */}
          <div className="px-3 py-1.5 border-t border-gray-100 bg-gray-50 flex items-center justify-between text-xs text-gray-500">
            <span>
              {trimmedQuery
                ? `${filteredScenes.length} match${filteredScenes.length === 1 ? '' : 'es'}${hasMore ? ' so far' : ''}`
                : totalAvailableCount
                  ? `Showing ${availableScenes.length} of ${totalAvailableCount} scenes`
                  : `${availableScenes.length} scene${availableScenes.length === 1 ? '' : 's'}`}
            </span>
            {hasMore && !loadingMore && (
              <button
                type="button"
                onClick={() => requestNextPage(true)}
                className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
              >
                Load more
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
