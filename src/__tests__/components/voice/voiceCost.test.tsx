// @vitest-environment jsdom
/** What a press un-proves or spends stands beside the button before it is pressed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VoiceCast } from '@/components/voice/voiceCast';
import { VoiceGenerate, neverApproved } from '@/components/voice/voiceGenerate';
import { OpenRound } from '@/components/voice/castingRoundPanel';
import { VoiceGame } from '@/components/voice/voiceApi';
import { costWords } from '@/components/voice/voiceRoomData';
import type { RoundView } from '@/lib/voice/castingDb';
import type { EditCost, QueueEntry, TakeProfile, VoiceRow } from '@/lib/voice/types';

const PROFILE: TakeProfile = { model: 'eleven_v3', speed: 1, stability: 0.5, style: 0 };
const voice = (id: string, status: VoiceRow['status'], takeProfile: TakeProfile | null = null): VoiceRow => ({
  id, gameId: 'gtai', characterId: 'rivet', name: `Voice ${id}`, providerVoiceId: null, source: 'stock', designPrompt: null, previews: [], status, createdAt: 0, updatedAt: 0, takeProfile,
});
const CAST = voice('v1', 'cast', PROFILE);
const OTHER = voice('v2', 'candidate');
const QUEUE = [{ speaker: 'rivet' }] as QueueEntry[];
let casts: Record<string, EditCost>;
let asked: string[];
let posted: string[];
let refuse: string | null;

beforeEach(() => {
  casts = { v2: { unproves: 6, proves: 0, chars: 410 } }; asked = []; posted = []; refuse = null;
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    const reply = (body: unknown) => Promise.resolve({ json: () => Promise.resolve(body) });
    if (init?.method === 'POST') { posted.push(url); return reply({ success: true, data: {} }); }
    asked.push(url);
    if (refuse) return reply({ success: false, error: refuse });
    const q = new URL(url, 'http://x').searchParams;
    if (!q.get('voiceId')) return reply({ success: true, data: { casts } });
    const speed = (JSON.parse(q.get('profile')!) as TakeProfile).speed;
    return reply({ success: true, data: { cost: speed === 1 ? { unproves: 0, proves: 0, chars: 0 } : { unproves: 1, proves: 0, chars: 72 } } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });
const inGame = (el: React.ReactNode) => render(<VoiceGame gameId="gtai">{el}</VoiceGame>);

describe('the cost in words', () => {
  it('counts what goes and what comes back; nothing changed says nothing', () => {
    expect(costWords({ unproves: 6, proves: 0, chars: 410 })).toBe('This un-proves 6 lines you approved. One new take of each is about 410 characters.');
    expect(costWords({ unproves: 0, proves: 1, chars: 0 })).toBe('1 line you approved before counts again.');
    expect(costWords({ unproves: 0, proves: 0, chars: 0 })).toBeNull();
    expect(costWords(undefined)).toBeNull();
  });
});

describe('Cast and Save profile', () => {
  it('Cast names the lines it un-proves on the button, before any write', async () => {
    inGame(<VoiceCast queue={QUEUE} voices={[CAST, OTHER]} gate="T" onChanged={() => {}} />);
    expect((await screen.findByTestId('voice-cast-cost')).textContent).toContain('un-proves 6 lines you approved');
    expect(screen.getByTestId('voice-cast-btn').textContent).toBe('Cast it and un-prove 6 lines');
    expect(posted).toEqual([]);
  });

  it('a voice whose cast changes nothing keeps the plain button; a count that can not be read is said', async () => {
    casts = {};
    inGame(<VoiceCast queue={QUEUE} voices={[CAST, OTHER]} gate="T" onChanged={() => {}} />);
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    expect(screen.getByTestId('voice-cast-btn').textContent).toBe('Cast this voice');
    cleanup();
    refuse = 'the store is busy';
    inGame(<VoiceCast queue={QUEUE} voices={[CAST, OTHER]} gate="T" onChanged={() => {}} />);
    expect(await screen.findByText(/What a cast would un-prove is not known \(the store is busy\)/)).toBeTruthy();
  });

  it('an edited profile says what saving it un-proves; the saved one asks nothing', async () => {
    inGame(<VoiceCast queue={QUEUE} voices={[CAST]} gate="T" onChanged={() => {}} />);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(screen.getByTestId('voice-profile-save').textContent).toBe('Save profile');
    fireEvent.change(screen.getByTestId('voice-profile-speed'), { target: { value: '1.2' } });
    await waitFor(() => expect(screen.getByTestId('voice-profile-save').textContent).toBe('Save and un-prove 1 line'));
    expect(screen.getByTestId('voice-profile-cost').textContent).toBe('This un-proves 1 line you approved. One new take of each is about 72 characters.');
    fireEvent.change(screen.getByTestId('voice-profile-speed'), { target: { value: '1' } });
    expect(screen.getByTestId('voice-profile-cost').textContent).toBe('');
    expect(posted).toEqual([]);
  });

  it('a take profile that can not be read says so, loads a recipe one can save, and can be cleared', async () => {
    const lost: VoiceRow = { ...CAST, takeProfile: null, profileUnreadable: true };
    inGame(<VoiceCast queue={QUEUE} voices={[lost]} gate="T" onChanged={() => {}} />);
    expect(screen.getByTestId('voice-profile').textContent).toContain('can not be read');
    expect((screen.getByTestId('voice-profile-model') as HTMLSelectElement).value).toBe('eleven_v3');
    expect(screen.queryByTestId('voice-profile-clear')).not.toBeNull();
    fireEvent.click(screen.getByTestId('voice-profile-save'));
    await waitFor(() => expect(posted.some((u) => u.endsWith('/voices/profile'))).toBe(true));
    expect(neverApproved([lost], lost, null)).toMatch(/^The take profile of Voice v1 can not be read/);
  });

  it('a round that casts another voice says it above the send', async () => {
    const round = {
      round: { id: 'r1', roundNo: 2, status: 'open', brief: 'b', sampleText: 's', createdAt: 1, ownerNote: null },
      candidates: [{ voice: { ...OTHER, previews: [] }, candidate: { label: 'gravel', verdict: 'pending', note: null, parentVoiceId: null, seed: null } }],
    } as unknown as RoundView;
    sessionStorage.setItem('pof:casting-draft:r1', JSON.stringify({ picks: {}, notes: {}, comment: '' }));
    sessionStorage.setItem('pof:casting-heard:r1', 'v2');
    inGame(<OpenRound r={round} gate="T" onChanged={() => {}} lineageName={() => null} />);
    fireEvent.click(screen.getByTestId('casting-decline'));
    expect(screen.getByTestId('casting-cost').textContent).toBe('');
    fireEvent.click(screen.getByTestId('casting-cast'));
    await waitFor(() => expect(screen.getByTestId('casting-cost').textContent).toContain('un-proves 6 lines you approved'));
    expect(posted).toEqual([]);
  });
});

describe('Generate', () => {
  it('says why no take of it could be approved', () => {
    expect(neverApproved([CAST, OTHER], CAST, null)).toBeNull();
    expect(neverApproved([CAST, OTHER], CAST, 'eleven_v3')).toBeNull();
    expect(neverApproved([CAST, OTHER], CAST, 'eleven_multilingual_v2')).toContain('the take profile of Voice v1 says eleven_v3, not eleven_multilingual_v2');
    expect(neverApproved([CAST, OTHER], OTHER, null)).toContain('Voice v1 is cast for this speaker, not Voice v2');
    expect(neverApproved([OTHER], OTHER, null)).toContain('auditions');
    expect(neverApproved([], undefined, null)).toBeNull();
  });

  it('shows the characters and that reason before the paid press', () => {
    inGame(<VoiceGenerate line={{ questId: 'q', lineId: 'l' }} text="0123456789" voices={[CAST, OTHER]} onGenerated={() => {}} />);
    expect(screen.getByTestId('voice-generate-cost').textContent).toBe('about 30 characters');
    expect(screen.queryByTestId('voice-generate-vain')).toBeNull();
    fireEvent.change(screen.getByTestId('voice-voice'), { target: { value: 'v2' } });
    expect(screen.getByTestId('voice-generate-vain').textContent).toContain('No take of this can be approved');
    expect(posted).toEqual([]);
  });
});
