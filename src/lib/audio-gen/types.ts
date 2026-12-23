/**
 * Provider-abstraction types for PoF audio asset generation (folder-05 §7).
 * Adding a new provider = a new file under providers/ + a registry entry.
 */

// ── the `tts` kind: speech with a chosen voice (providers/elevenlabs-speech.ts, the Voice room) ──

export interface SpeechSettings {
  model: string;
  stability: number;
  similarityBoost: number;
  style: number;
  speed: number;
}

export interface SpeechRequest {
  providerVoiceId: string;
  text: string;
  /** Delivery direction in words; sent as audio tags only where the model supports them. */
  direction: string;
  settings: SpeechSettings;
}

export interface SpeechResult {
  bytes: Buffer;
  format: 'mp3';
  /** Exactly what was sent and billed. */
  sentText: string;
  chars: number;
}

export interface SpeechDesignRequest {
  /** The voice description (from the character's voice bible). Never a real person. */
  description: string;
  /** 100-1000 chars the previews speak. */
  text: string;
  /** The design model; default `DESIGN_MODEL`. `eleven_ttv_v3` is the expressive v3 design model. */
  model?: string;
  /** A fixed seed: the same seed with a refined description keeps a voice's identity (casting "iterate"). */
  seed?: number;
}

export interface SpeechDesignResult {
  previews: Array<{ generatedVoiceId: string; bytes: Buffer; durationMs: number | null }>;
  text: string;
  chars: number;
}
