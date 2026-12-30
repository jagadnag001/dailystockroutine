import React, { useEffect, useRef, useState } from 'react';
import type { ChartVisualConfig, TimeframeKey } from '../types';
import { attachChartCrosshair, drawCandlestickChart } from '../charts/candlestick';
import { getTapeAnalysis, isLiveYahooStale, queueAutoFetchYahoo } from '../engine/marketApi';
import { getFinvizProxyUrl } from '../utils/finviz';

interface CandlestickCanvasProps {
  sym: string;
  tf: TimeframeKey;
  config: ChartVisualConfig;
  dataVersion: number;
  height?: number | string;
  maxBars?: number;
  compact?: boolean;
  interactive?: boolean;
  className?: string;
}

export const CandlestickCanvas: React.FC<CandlestickCanvasProps> = ({
  sym,
  tf,
  config,
  dataVersion,
  height = 420,
  maxBars,
  compact = false,
  interactive = true,
  className = '',
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const isFinviz = config.theme === 'finviz';
  const finvizUrl = isFinviz ? getFinvizProxyUrl(sym, tf) : '';
  const [fvStatus, setFvStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  useEffect(() => {
    if (!isFinviz) return;
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setFvStatus('loaded');
    } else {
      setFvStatus('loading');
    }
  }, [isFinviz, finvizUrl]);

  const useCanvas = !isFinviz || fvStatus === 'error';

  // Auto-fetch live Yahoo Finance bars for this exact symbol & timeframe when visible
  useEffect(() => {
    if (!useCanvas) return;
    if (!isLiveYahooStale(sym, tf)) return;
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      queueAutoFetchYahoo(sym, tf);
      return;
    }
    let queued = false;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !queued) {
            queued = true;
            queueAutoFetchYahoo(sym, tf);
            io.disconnect();
            break;
          }
        }
      },
      { rootMargin: '280px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [useCanvas, sym, tf]);

  useEffect(() => {
    if (!useCanvas) return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const { analysis, source } = getTapeAnalysis(sym, tf);
    const drawOpts = {
      sym,
      analysis,
      config,
      maxBars,
      compact,
      sourceTag: source,
    };

    let detach = () => {};
    const paint = () => {
      detach();
      if (interactive && !compact) {
        detach = attachChartCrosshair(canvas, drawOpts);
      } else {
        drawCandlestickChart(canvas, { ...drawOpts, hoverIndex: null });
        detach = () => {};
      }
    };

    paint();

    const ro = new ResizeObserver(() => {
      paint();
    });
    ro.observe(wrap);

    return () => {
      detach();
      ro.disconnect();
    };
  }, [useCanvas, sym, tf, config, dataVersion, maxBars, compact, interactive, height]);

  const isFixedModalHeight = typeof height !== 'number';

  return (
    <div
      ref={wrapRef}
      className={className}
      data-testid={`chart-pane-${sym}-${tf}`}
      data-chart-mode={isFinviz ? 'finviz' : config.theme}
      style={{
        width: '100%',
        height: isFinviz && !isFixedModalHeight ? 'auto' : typeof height === 'number' ? `${height}px` : height,
        aspectRatio: isFinviz && !isFixedModalHeight ? '900 / 340' : undefined,
        maxHeight: isFinviz && typeof height === 'number' ? `${height}px` : undefined,
        position: 'relative',
        background: isFinviz ? '#22262C' : undefined,
        overflow: 'hidden',
      }}
    >
      {isFinviz && fvStatus !== 'error' ? (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#22262C',
            position: 'relative',
          }}
        >
          {fvStatus === 'loading' && (
            <span
              style={{
                position: 'absolute',
                fontSize: compact ? 10 : 11,
                fontWeight: 600,
                color: '#94A3B8',
                letterSpacing: '0.02em',
                pointerEvents: 'none',
              }}
            >
              Loading Finviz {sym} ({tf})…
            </span>
          )}
          <img
            key={finvizUrl}
            ref={imgRef}
            src={finvizUrl}
            alt={`${sym} ${tf} Finviz candlestick chart`}
            data-testid={`finviz-img-${sym}-${tf}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setFvStatus('loaded')}
            onError={() => setFvStatus('error')}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              display: 'block',
              opacity: fvStatus === 'loaded' ? 1 : 0,
              transition: 'opacity 120ms ease',
            }}
          />
        </div>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            style={{
              width: '100%',
              height: '100%',
              display: 'block',
            }}
          />
          {isFinviz && fvStatus === 'error' && (
            <span
              style={{
                position: 'absolute',
                top: 6,
                right: 8,
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 4,
                background: 'rgba(241, 245, 249, 0.92)',
                border: '1px solid #CBD5E1',
                color: '#475569',
                pointerEvents: 'none',
              }}
            >
              Finviz N/A · Local
            </span>
          )}
        </>
      )}
    </div>
  );
};
