import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDown,
  Mail,
  Search,
  X,
} from 'lucide-react';
import {
  GuideBlock,
  GuideSection,
  HELP_GUIDES,
  HelpGuideId,
  serializeGuideToText,
} from '../data/helpGuides';
import { downloadSupportDoc } from '../engine/fileIO';

interface HelpGuideModalProps {
  open: boolean;
  initialGuide: HelpGuideId;
  onClose: () => void;
  onNotify?: (msg: string, tone?: 'info' | 'error') => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countOccurrences(text: string, query: string): number {
  if (!query) return 0;
  const re = new RegExp(escapeRegExp(query), 'gi');
  const matches = text.match(re);
  return matches ? matches.length : 0;
}

function countSectionMatches(sec: GuideSection, query: string): number {
  if (!query) return 0;
  let total = countOccurrences(sec.title, query);
  for (const b of sec.blocks) {
    if (b.type === 'paragraph') total += countOccurrences(b.text, query);
    else if (b.type === 'bullets' || b.type === 'steps') {
      for (const item of b.items) total += countOccurrences(item, query);
    } else if (b.type === 'tip') {
      total += countOccurrences(b.title, query) + countOccurrences(b.text, query);
    } else if (b.type === 'code') {
      total += countOccurrences(b.label || '', query) + countOccurrences(b.code, query);
    } else if (b.type === 'table') {
      for (const h of b.headers) total += countOccurrences(h, query);
      for (const row of b.rows) {
        for (const cell of row) total += countOccurrences(cell, query);
      }
    }
  }
  return total;
}

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({
  open,
  initialGuide,
  onClose,
  onNotify,
}) => {
  const [activeGuideId, setActiveGuideId] = useState<HelpGuideId>(initialGuide);
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const docScrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setActiveGuideId(initialGuide);
      setSearchQuery('');
      setActiveMatchIdx(0);
      const firstSec = HELP_GUIDES[initialGuide]?.sections[0]?.id ?? '';
      setActiveSectionId(firstSec);
      requestAnimationFrame(() => {
        docScrollRef.current?.scrollTo({ top: 0 });
      });
    }
  }, [open, initialGuide]);

  const guide = HELP_GUIDES[activeGuideId];
  const trimmedQuery = searchQuery.trim();

  // Compute per-section and total search matches
  const sectionMatchCounts = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    if (trimmedQuery) {
      for (const sec of guide.sections) {
        const c = countSectionMatches(sec, trimmedQuery);
        map.set(sec.id, c);
        total += c;
      }
    }
    return { map, total };
  }, [guide, trimmedQuery]);

  // Reset active match index whenever query or guide changes
  useEffect(() => {
    setActiveMatchIdx(0);
  }, [trimmedQuery, activeGuideId]);

  // Scroll the active highlighted <mark> into view when stepping through search results
  useEffect(() => {
    if (!open || !trimmedQuery || sectionMatchCounts.total === 0) return;
    const container = docScrollRef.current;
    if (!container) return;
    const marks = container.querySelectorAll<HTMLElement>('mark[data-help-match="true"]');
    if (marks.length === 0) return;
    const safeIdx = ((activeMatchIdx % marks.length) + marks.length) % marks.length;
    marks.forEach((m, idx) => {
      if (idx === safeIdx) {
        m.style.backgroundColor = 'var(--e3d-accent)';
        m.style.color = 'var(--e3d-accent-fg)';
        m.style.outline = '2px solid var(--e3d-accent)';
      } else {
        m.style.backgroundColor = 'rgba(250, 204, 21, 0.35)';
        m.style.color = 'inherit';
        m.style.outline = 'none';
      }
    });
    marks[safeIdx].scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [open, trimmedQuery, activeMatchIdx, sectionMatchCounts.total, activeGuideId]);

  // Keyboard shortcuts inside Help Viewer (Escape closes, Ctrl+F focuses in-guide search)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const switchGuide = (id: HelpGuideId) => {
    setActiveGuideId(id);
    setActiveSectionId(HELP_GUIDES[id].sections[0]?.id ?? '');
    setActiveMatchIdx(0);
    requestAnimationFrame(() => {
      docScrollRef.current?.scrollTo({ top: 0 });
    });
  };

  const jumpToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    const el = docScrollRef.current?.querySelector<HTMLElement>(`#help-sec-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const stepMatch = (delta: number) => {
    const total = sectionMatchCounts.total;
    if (total === 0) return;
    setActiveMatchIdx((prev) => (prev + delta + total) % total);
  };

  const handleCopyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      onNotify?.(`Copied ${label} to clipboard.`);
      setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      onNotify?.('Could not access clipboard; you can select and copy directly from the document.', 'error');
    }
  };

  const renderHighlighted = (text: string): React.ReactNode => {
    if (!trimmedQuery) return text;
    const parts = text.split(new RegExp(`(${escapeRegExp(trimmedQuery)})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === trimmedQuery.toLowerCase() ? (
        <mark
          key={i}
          data-help-match="true"
          className="rounded-sm px-0.5 transition-colors"
          style={{ backgroundColor: 'rgba(250, 204, 21, 0.35)', color: 'inherit' }}
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
  };

  const renderBlock = (block: GuideBlock, idx: number, secId: string) => {
    if (block.type === 'paragraph') {
      return (
        <p key={idx} className="text-xs leading-relaxed" style={{ color: 'var(--e3d-text)' }}>
          {renderHighlighted(block.text)}
        </p>
      );
    }
    if (block.type === 'bullets') {
      return (
        <ul key={idx} className="space-y-1.5 pl-4 list-disc text-xs leading-relaxed" style={{ color: 'var(--e3d-text)' }}>
          {block.items.map((item, i) => (
            <li key={i}>{renderHighlighted(item)}</li>
          ))}
        </ul>
      );
    }
    if (block.type === 'steps') {
      return (
        <ol key={idx} className="space-y-1.5 pl-5 list-decimal text-xs leading-relaxed" style={{ color: 'var(--e3d-text)' }}>
          {block.items.map((item, i) => (
            <li key={i}>{renderHighlighted(item)}</li>
          ))}
        </ol>
      );
    }
    if (block.type === 'tip') {
      return (
        <div
          key={idx}
          className="rounded-lg border p-3 text-xs leading-relaxed space-y-1"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-accent)',
          }}
        >
          <div className="font-semibold" style={{ color: 'var(--e3d-accent)' }}>
            Tip · {renderHighlighted(block.title)}
          </div>
          <p style={{ color: 'var(--e3d-text)' }}>{renderHighlighted(block.text)}</p>
        </div>
      );
    }
    if (block.type === 'code') {
      const copyKey = `${secId}-code-${idx}`;
      return (
        <div
          key={idx}
          className="rounded-lg border overflow-hidden"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-border)',
          }}
        >
          <div
            className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-[11px]"
            style={{ borderColor: 'var(--e3d-border)', color: 'var(--e3d-text-muted)' }}
          >
            <span className="font-mono truncate">{block.label ? renderHighlighted(block.label) : 'Configuration'}</span>
            <button
              type="button"
              onClick={() => handleCopyText(copyKey, block.code, block.label || 'code snippet')}
              className="flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: 'var(--e3d-border)',
                color: copiedId === copyKey ? 'var(--e3d-accent)' : 'var(--e3d-text)',
              }}
            >
              {copiedId === copyKey ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedId === copyKey ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre
            className="p-3 text-[11px] font-mono leading-relaxed overflow-x-auto"
            style={{ color: 'var(--e3d-text)' }}
          >
            <code>{renderHighlighted(block.code)}</code>
          </pre>
        </div>
      );
    }
    if (block.type === 'table') {
      return (
        <div
          key={idx}
          className="rounded-lg border overflow-hidden"
          style={{ borderColor: 'var(--e3d-border)' }}
        >
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr
                style={{
                  backgroundColor: 'var(--e3d-surface-2)',
                  color: 'var(--e3d-text-muted)',
                }}
              >
                {block.headers.map((h, i) => (
                  <th
                    key={i}
                    className="px-3 py-2 font-semibold border-b text-[11px]"
                    style={{ borderColor: 'var(--e3d-border)' }}
                  >
                    {renderHighlighted(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="border-b last:border-b-0"
                  style={{ borderColor: 'var(--e3d-border)' }}
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-3 py-2 align-top leading-relaxed ${
                        cIdx === 0 ? 'font-mono font-medium whitespace-nowrap' : ''
                      }`}
                      style={{ color: cIdx === 0 ? 'var(--e3d-accent)' : 'var(--e3d-text)' }}
                    >
                      {renderHighlighted(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    return null;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.62)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[86vh] max-h-[820px] rounded-xl border shadow-2xl flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--e3d-surface)',
          borderColor: 'var(--e3d-border)',
          color: 'var(--e3d-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Help Window Header & Search Bar */}
        <div
          className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{
            backgroundColor: 'var(--e3d-surface-2)',
            borderColor: 'var(--e3d-border)',
          }}
        >
          {/* Left: Guide Switcher */}
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 shrink-0" style={{ color: 'var(--e3d-accent)' }} />
            <div
              className="flex items-center p-0.5 rounded-lg border"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: 'var(--e3d-border)',
              }}
            >
              {(['user-guide', 'mcp-guide'] as HelpGuideId[]).map((id) => {
                const active = activeGuideId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => switchGuide(id)}
                    className="px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--e3d-accent)' : 'transparent',
                      color: active ? 'var(--e3d-accent-fg)' : 'var(--e3d-text-muted)',
                    }}
                  >
                    {HELP_GUIDES[id].shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center: In-Guide Live Search with Prev / Next Match Stepping */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border flex-1 max-w-sm min-w-[200px]"
            style={{
              backgroundColor: 'var(--e3d-surface)',
              borderColor: trimmedQuery ? 'var(--e3d-accent)' : 'var(--e3d-border)',
            }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--e3d-text-muted)' }} />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  stepMatch(e.shiftKey ? -1 : 1);
                }
              }}
              placeholder="Search this guide (Ctrl+F)..."
              className="w-full bg-transparent text-xs outline-none"
              style={{ color: 'var(--e3d-text)' }}
            />
            {trimmedQuery && (
              <>
                <span
                  className="text-[10px] font-mono tabular-nums whitespace-nowrap shrink-0"
                  style={{ color: 'var(--e3d-text-muted)' }}
                >
                  {sectionMatchCounts.total > 0
                    ? `${(activeMatchIdx % sectionMatchCounts.total) + 1}/${sectionMatchCounts.total}`
                    : '0/0'}
                </span>
                <button
                  type="button"
                  onClick={() => stepMatch(-1)}
                  disabled={sectionMatchCounts.total === 0}
                  className="p-0.5 rounded hover:opacity-80 disabled:opacity-30 cursor-pointer"
                  title="Previous match (Shift+Enter)"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => stepMatch(1)}
                  disabled={sectionMatchCounts.total === 0}
                  className="p-0.5 rounded hover:opacity-80 disabled:opacity-30 cursor-pointer"
                  title="Next match (Enter)"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-0.5 rounded hover:opacity-80 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              </>
            )}
          </div>

          {/* Right: Copy All, Optional Download, & Close */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleCopyText('full-guide', serializeGuideToText(guide), guide.shortLabel)
              }
              className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--e3d-surface)',
                borderColor: 'var(--e3d-border)',
                color: copiedId === 'full-guide' ? 'var(--e3d-accent)' : 'var(--e3d-text)',
              }}
              title="Copy the entire guide text so you can paste it into any document"
            >
              {copiedId === 'full-guide' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedId === 'full-guide' ? 'Copied' : 'Copy All'}
            </button>

            {guide.downloadFilename && (
              <button
                type="button"
                onClick={() => {
                  downloadSupportDoc(guide.downloadFilename!)
                    .then(() => onNotify?.(`Downloaded ${guide.downloadFilename}.`))
                    .catch((err) =>
                      onNotify?.(
                        err instanceof Error ? err.message : 'Download failed.',
                        'error'
                      )
                    );
                }}
                className="px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--e3d-surface)',
                  borderColor: 'var(--e3d-border)',
                  color: 'var(--e3d-text)',
                }}
                title="Download Word (.docx) copy"
              >
                <FileDown className="w-3.5 h-3.5" />
                .docx
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--e3d-text-muted)' }}
              title="Close Help Window (Esc)"
              aria-label="Close Help Window"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main 2-Pane Body: Table of Contents + Scrollable Document */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Navigable Table of Contents */}
          <nav
            aria-label="Guide chapters"
            className="w-60 border-r p-3 overflow-y-auto shrink-0 space-y-1 hidden sm:block"
            style={{
              backgroundColor: 'var(--e3d-surface-2)',
              borderColor: 'var(--e3d-border)',
            }}
          >
            <div
              className="px-2 pb-1.5 text-[10px] font-semibold tracking-wide"
              style={{ color: 'var(--e3d-text-muted)' }}
            >
              Contents
            </div>
            {guide.sections.map((sec) => {
              const isActive = activeSectionId === sec.id;
              const matchCount = sectionMatchCounts.map.get(sec.id) ?? 0;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => jumpToSection(sec.id)}
                  className="w-full text-left px-2.5 py-2 rounded-md text-xs transition-colors flex items-start justify-between gap-2 cursor-pointer"
                  style={{
                    backgroundColor: isActive ? 'var(--e3d-surface-hover)' : 'transparent',
                    color: isActive ? 'var(--e3d-accent)' : 'var(--e3d-text)',
                    fontWeight: isActive ? 600 : 400,
                  }}
                >
                  <span className="leading-snug">
                    <span className="font-mono text-[10px] mr-1.5" style={{ color: 'var(--e3d-text-muted)' }}>
                      {sec.number}
                    </span>
                    {sec.title}
                  </span>
                  {trimmedQuery && matchCount > 0 && (
                    <span
                      className="text-[10px] font-mono tabular-nums shrink-0 mt-0.5"
                      style={{ color: 'var(--e3d-accent)' }}
                    >
                      {matchCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Selectable Document Viewer */}
          <div
            ref={docScrollRef}
            className="flex-1 overflow-y-auto px-6 sm:px-10 py-8 select-text"
          >
            <article className="max-w-3xl mx-auto space-y-8">
              {/* Document Masthead: Large Favicon Logo -> App Name -> Title -> Horizontal Line -> Right-Justified Revision, Date & Credits */}
              <header className="space-y-4">
                <div className="flex flex-col items-center text-center space-y-2.5">
                  <img
                    src="/assets/aistudio/easy_3d_app_icon_1796963928611_c31caefd.jpg"
                    alt="Easy 3D application logo"
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-2xl object-cover border shadow-md"
                    style={{ borderColor: 'var(--e3d-border)' }}
                  />
                  <div
                    className="text-sm font-bold tracking-tight"
                    style={{ color: 'var(--e3d-accent)' }}
                  >
                    {guide.appName}
                  </div>
                  <h1 className="text-2xl font-bold tracking-tight text-balance">
                    {guide.title}
                  </h1>
                  <p
                    className="text-xs leading-relaxed max-w-xl"
                    style={{ color: 'var(--e3d-text-muted)' }}
                  >
                    {guide.subtitle}
                  </p>
                </div>

                <hr style={{ borderColor: 'var(--e3d-border)' }} />

                {/* Right-Justified Revision, Release Date & Creator / Author Credits */}
                <div
                  className="text-right text-[11px] leading-relaxed space-y-0.5"
                  style={{ color: 'var(--e3d-text-muted)' }}
                >
                  <div className="font-mono tabular-nums font-semibold" style={{ color: 'var(--e3d-text)' }}>
                    {guide.revision} · Released {guide.releaseDate}
                  </div>
                  <div>
                    Creator: <span className="font-medium" style={{ color: 'var(--e3d-text)' }}>{guide.creatorName}</span>
                    {' · '}
                    <a
                      href={`mailto:${guide.creatorEmail}`}
                      className="inline-flex items-center gap-1 underline hover:opacity-80"
                      style={{ color: 'var(--e3d-accent)' }}
                    >
                      <Mail className="w-3 h-3 inline" />
                      {guide.creatorEmail}
                    </a>
                  </div>
                  <div>
                    Author: <span className="font-medium" style={{ color: 'var(--e3d-text)' }}>{guide.authorCredit}</span>
                  </div>
                  <div className="italic pt-0.5">{guide.creatorNote}</div>
                </div>
              </header>

              {/* Document Chapters */}
              <div className="space-y-8 pb-8">
                {guide.sections.map((sec) => (
                  <section
                    key={sec.id}
                    id={`help-sec-${sec.id}`}
                    className="scroll-mt-4 space-y-3"
                  >
                    <h2
                      className="text-base font-bold pb-1.5 border-b flex items-baseline gap-2"
                      style={{ borderColor: 'var(--e3d-border)' }}
                    >
                      <span className="font-mono text-xs" style={{ color: 'var(--e3d-accent)' }}>
                        {sec.number}.
                      </span>
                      <span>{renderHighlighted(sec.title)}</span>
                    </h2>
                    <div className="space-y-3">
                      {sec.blocks.map((block, idx) => renderBlock(block, idx, sec.id))}
                    </div>
                  </section>
                ))}
              </div>
            </article>
          </div>
        </div>
      </div>
    </div>
  );
};
