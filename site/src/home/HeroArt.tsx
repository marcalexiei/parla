'use client';
import type { CSSProperties, ReactNode } from 'react';

import './home.css';

const speaks = [
  ['it', 'parla'],
  ['en', 'speaks'],
  ['de', 'spricht'],
  ['es', 'habla'],
  ['ja', '話す'],
  ['fr', 'parle'],
  ['el', 'μιλάει'],
  ['pt', 'fala'],
  ['ru', 'говорит'],
  ['nl', 'spreekt'],
  ['ar', 'يتكلم'],
  ['pl', 'mówi'],
  ['zh', '说'],
  ['sv', 'talar'],
  ['ko', '말한다'],
  ['tr', 'konuşur'],
  ['ro', 'vorbește'],
] as const;

/** Seconds each word shows. */
const SAY = 2;
const cycle = speaks.length * SAY;
const at = (seconds: number): string => `${((seconds / cycle) * 100).toFixed(3)}%`;
// Percentages of the whole cycle, so they follow the number of words
const sayKeyframes = `@keyframes home-say {
  0%, ${at(0.1)} { opacity: 0 }
  ${at(0.35)}, ${at(1.75)} { opacity: 1 }
  ${at(1.95)}, 100% { opacity: 0 }
}`;

function Speaks(): ReactNode {
  return (
    <svg
      className="home-speaks"
      style={{ '--cycle': `${cycle}s` } as CSSProperties}
      viewBox="0 0 340 124"
      role="img"
      aria-label="Parla: it speaks many languages">
      <style>{sayKeyframes}</style>
      <path
        fill="#2563EB"
        d="M38 7H302A32 32 0 0 1 334 39V71A32 32 0 0 1 302 103H38L12.5 122.2A4 4 0 0 1 6 119V39A32 32 0 0 1 38 7Z"
      />
      <g
        transform="translate(0 4)"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round">
        <path d="M47 24A11 11 0 0 0 36 35V41Q36 51 23 51Q36 51 36 61V67A11 11 0 0 0 47 78" />
        <path d="M293 24A11 11 0 0 1 304 35V41Q304 51 317 51Q304 51 304 61V67A11 11 0 0 1 293 78" />
      </g>
      <rect className="dash" x="152" y="50.5" width="36" height="9" rx="4.5" fill="#38BDF8" />
      {speaks.map(([lang, word], index) => (
        <g key={lang} className="say" style={{ animationDelay: `${index * SAY}s` }}>
          <text className="word" x="170" y="61" lang={lang}>
            {word}
          </text>
          <text className="lang" x="170" y="83">
            {lang}
          </text>
        </g>
      ))}
    </svg>
  );
}

interface WordProps {
  readonly x: number;
  readonly y: number;
  readonly size?: 13 | 16;
  readonly tone?: 'call' | 'comment' | 'error' | 'keyword' | 'number';
  readonly text: string;
}

/** `textLength` keeps every word on a 0.6em grid, whatever the monospace font. */
function Word({ x, y, size = 16, tone, text }: WordProps): ReactNode {
  return (
    <text
      className={tone}
      x={x}
      y={y}
      fontSize={size}
      textLength={Math.round(text.length * size * 6) / 10}>
      {text}
    </text>
  );
}

function TypedCall(): ReactNode {
  return (
    <svg
      className="home-typed-call"
      viewBox="0 0 440 164"
      role="img"
      aria-label="TypeScript reports the missing count param of t.checkout.cart.items(), and accepts it once passed">
      <rect className="panel" x=".5" y=".5" width="439" height="163" rx="10" />
      <g className="buttons">
        <circle cx="22" cy="20" r="5" />
        <circle cx="40" cy="20" r="5" />
        <circle cx="58" cy="20" r="5" />
      </g>
      <Word x={32} y={62} tone="keyword" text="const" />
      <Word x={89.6} y={62} text="t" />
      <Word x={108.8} y={62} text="=" />
      <Word x={128} y={62} tone="keyword" text="await" />
      <Word x={185.6} y={62} text="parla." />
      <Word x={243.2} y={62} tone="call" text="load" />
      <Word x={281.6} y={62} text="([checkout]);" />
      <g className="line">
        <Word x={32} y={94} text="t.checkout.cart." />
        <Word x={185.6} y={94} tone="call" text="items" />
        <Word x={233.6} y={94} text="(" />
        <Word x={243.2} y={94} text="{" />
        <Word x={262.4} y={94} text="count:" />
        <Word x={329.6} y={94} tone="number" text="3" />
        <Word x={348.8} y={94} text="}" />
        <g className="tail">
          <rect className="cover-up" x="243.2" y="78" width="124.8" height="22" />
          <Word x={243.2} y={94} text=");" />
          <rect className="caret" x="243.2" y="79" width="2" height="20" />
        </g>
        <g className="done">
          <Word x={32} y={126} tone="comment" text="//" />
          <Word x={60.8} y={126} tone="comment" text='"3' />
          <Word x={89.6} y={126} tone="comment" text='items"' />
        </g>
        <g className="typing">
          <rect className="cover-up" x="32" y="78" width="230.4" height="22" />
          <rect className="cursor" x="32" y="79" width="2" height="20" />
        </g>
        <g className="failure">
          <path
            className="squiggle"
            d="M185.6 102l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3l3 -3l3 3"
          />
          <rect className="hint" x="32" y="112" width="348" height="34" rx="6" />
          <Word x={46} y={133.5} size={13} tone="error" text="Expected" />
          <Word x={116.2} y={133.5} size={13} tone="error" text="1" />
          <Word x={131.8} y={133.5} size={13} tone="error" text="arguments," />
          <Word x={217.6} y={133.5} size={13} tone="error" text="but" />
          <Word x={248.8} y={133.5} size={13} tone="error" text="got" />
          <Word x={280} y={133.5} size={13} tone="error" text="0." />
          <Word x={303.4} y={133.5} size={13} tone="error" text="ts(2554)" />
        </g>
      </g>
      <rect className="border" x=".5" y=".5" width="439" height="163" rx="10" />
    </svg>
  );
}

/** The typed call, and the bubble it speaks in. */
export function HeroArt(): ReactNode {
  return (
    <div className="home-art">
      <Speaks />
      <TypedCall />
    </div>
  );
}
