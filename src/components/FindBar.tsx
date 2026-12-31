import React, { useEffect, useRef } from 'react';
import { ChevronUp, ChevronDown, X, Search } from 'lucide-react';

interface FindBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  matchCount: number;
  activeMatchIndex: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  searching: boolean;
}

export const FindBar: React.FC<FindBarProps> = ({
  query,
  onQueryChange,
  matchCount,
  activeMatchIndex,
  onPrev,
  onNext,
  onClose,
  searching,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div className="find-bar" role="search">
      <Search size={14} style={{ color: 'var(--text-muted)' }} />
      <input
        ref={inputRef}
        type="text"
        placeholder="Find in document..."
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (e.shiftKey) onPrev();
            else onNext();
          } else if (e.key === 'Escape') {
            onClose();
          }
        }}
      />
      <span className="find-count">
        {searching
          ? '...'
          : matchCount > 0
            ? `${activeMatchIndex + 1} / ${matchCount}`
            : query.trim()
              ? '0 / 0'
              : ''}
      </span>
      <button className="icon-btn" onClick={onPrev} disabled={matchCount === 0} title="Previous">
        <ChevronUp size={15} />
      </button>
      <button className="icon-btn" onClick={onNext} disabled={matchCount === 0} title="Next">
        <ChevronDown size={15} />
      </button>
      <button className="icon-btn" onClick={onClose} title="Close (Esc)">
        <X size={15} />
      </button>
    </div>
  );
};
