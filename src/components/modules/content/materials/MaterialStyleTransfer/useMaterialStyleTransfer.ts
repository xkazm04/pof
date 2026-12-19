import { useState, useCallback, useRef, useMemo } from 'react';
import { formatBytes } from '@/lib/format';
import { logger } from '@/lib/logger';
import type { ApiResponse } from '@/types/api';
import type { AnalyzedProperties, StyleOverrides, StyleTransferConfig } from '@/lib/legacy-types/material-style-transfer/types';

/** Upload ceiling advertised on the drop zone — rejections must say so, not fail mute. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Returns the reason a file can't be used as a reference, or null when it's fine. */
function rejectionReason(file: File): string | null {
  if (!file.type.startsWith('image/')) {
    return `"${file.name}" is not an image (${file.type || 'unknown type'}) — use a PNG or JPG screenshot.`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `"${file.name}" is ${formatBytes(file.size)} — over the ${formatBytes(MAX_UPLOAD_BYTES)} upload limit.`;
  }
  return null;
}

export function useMaterialStyleTransfer(onGenerate: (config: StyleTransferConfig) => void) {
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [referenceDescription, setReferenceDescription] = useState('');
  const [analysis, setAnalysis] = useState<AnalyzedProperties | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [adjustmentsOpen, setAdjustmentsOpen] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Latest-wins token: an analysis answers the reference it was asked about. Clearing or
  // replacing that reference mints a new token, so a late completion is inert.
  const analyzeTokenRef = useRef(0);
  // Same rule for the file read: each pick mints a token, so an older (larger) read that
  // finishes after a newer pick can neither replace the reference nor report an error.
  const readTokenRef = useRef(0);

  // Adjustable overrides on top of analysis
  // One record, one setter, one reset: an absent key means "as analyzed".
  const [overrides, setOverrides] = useState<StyleOverrides>({});
  const setOverride = useCallback(<K extends keyof StyleOverrides>(key: K, value: StyleOverrides[K] | null) => {
    setOverrides((prev) => {
      if (value === null) {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: value };
    });
  }, []);
  const clearOverrides = useCallback(() => setOverrides({}), []);

  const effectiveAnalysis = useMemo(() => {
    if (!analysis) return null;
    return { ...analysis, ...overrides };
  }, [analysis, overrides]);

  /** One accept path for both the picker and the drop zone — every rejection reports why. */
  const acceptFile = useCallback((file: File) => {
    const reason = rejectionReason(file);
    if (reason) {
      setUploadError(reason);
      return;
    }
    const readToken = ++readTokenRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      if (readToken !== readTokenRef.current) return;
      analyzeTokenRef.current += 1;
      setIsAnalyzing(false);
      setUploadError(null);
      setImageDataUrl(reader.result as string);
      setAnalysis(null);
      setAnalyzeError(null);
      clearOverrides();
    };
    reader.onerror = () => {
      if (readToken !== readTokenRef.current) return;
      logger.warn('[MaterialStyleTransfer] reference file could not be read', reader.error);
      setUploadError(`"${file.name}" could not be read — the file may be corrupt or still downloading.`);
    };
    reader.readAsDataURL(file);
  }, [clearOverrides]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    // No file means the picker was dismissed — that is not a failure to report.
    const file = e.target.files?.[0];
    // Clear the input so re-picking the *same* file after a rejection still fires `change`.
    e.target.value = '';
    if (file) acceptFile(file);
  }, [acceptFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file) {
      setUploadError('That drop carried no file — drag a PNG or JPG screenshot onto this panel.');
      return;
    }
    acceptFile(file);
  }, [acceptFile]);

  const handleClearImage = useCallback(() => {
    readTokenRef.current += 1;
    analyzeTokenRef.current += 1;
    setIsAnalyzing(false);
    setImageDataUrl(null);
    setAnalysis(null);
    setAnalyzeError(null);
    setUploadError(null);
    clearOverrides();
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [clearOverrides]);

  const handleAnalyze = useCallback(async () => {
    if (!imageDataUrl && !referenceDescription.trim()) return;
    const token = ++analyzeTokenRef.current;
    const isCurrent = () => token === analyzeTokenRef.current;
    setIsAnalyzing(true);
    setAnalyzeError(null);

    try {
      const res = await fetch('/api/style-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'analyze',
          imageDataUrl,
          description: referenceDescription,
        }),
      });
      // Typed, and every field guarded: an envelope that says `success` but
      // carries no analysis used to throw on `json.data.analysis` INSIDE the try,
      // so the catch below reported it as a connection problem — blaming the
      // user's network for a malformed server response.
      // A non-JSON reply (an HTML error page, a proxy 502) is the server's fault, not a
      // parse message for the user: name it with its status instead of echoing the
      // SyntaxError ("Unexpected token '<' ...") verbatim.
      let json: ApiResponse<{ analysis?: AnalyzedProperties }>;
      try {
        json = (await res.json()) as ApiResponse<{ analysis?: AnalyzedProperties }>;
      } catch (parseError) {
        if (!isCurrent()) return;
        logger.warn('[MaterialStyleTransfer] analyze reply was not JSON', res.status, parseError);
        setAnalyzeError(`The analyzer sent an unreadable reply (HTTP ${res.status}) — retry, or check the server log.`);
        return;
      }
      if (!isCurrent()) return;
      if (json.success && json.data?.analysis) {
        setAnalysis(json.data.analysis);
        setAdjustmentsOpen(true);
      } else if (json.success) {
        logger.warn('[MaterialStyleTransfer] analyze succeeded with no analysis payload', json);
        setAnalyzeError(
          'The analyzer returned no material properties — try a different image or a more specific description.',
        );
      } else {
        setAnalyzeError(
          typeof json.error === 'string' && json.error
            ? json.error
            : 'The reference could not be analyzed — try a different image or description.',
        );
      }
    } catch (error) {
      if (!isCurrent()) return;
      logger.error('[MaterialStyleTransfer] analysis request failed', error);
      setAnalyzeError(
        error instanceof Error && error.message
          ? error.message
          : 'The analysis request failed — check your connection and retry.',
      );
    } finally {
      if (isCurrent()) setIsAnalyzing(false);
    }
  }, [imageDataUrl, referenceDescription]);

  const handleGenerate = useCallback(() => {
    onGenerate({
      imageDataUrl,
      referenceDescription,
      analysis: effectiveAnalysis,
      adjustments: { ...overrides },
    });
  }, [onGenerate, imageDataUrl, referenceDescription, effectiveAnalysis, overrides]);

  const handleExampleClick = useCallback((desc: string) => {
    setReferenceDescription(desc);
  }, []);

  return {
    imageDataUrl,
    referenceDescription,
    setReferenceDescription,
    analysis,
    isAnalyzing,
    analyzeError,
    uploadError,
    adjustmentsOpen,
    setAdjustmentsOpen,
    compareMode,
    setCompareMode,
    fileInputRef,
    overrides,
    setOverride,
    effectiveAnalysis,
    handleFileSelect,
    handleDrop,
    handleClearImage,
    handleAnalyze,
    handleGenerate,
    handleExampleClick,
  };
}
