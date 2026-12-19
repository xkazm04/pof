"""Analyse the actual stereo master. Requires NumPy and Python, no beat tracker."""
from pathlib import Path
import json
import wave
import numpy as np

HERE = Path(__file__).resolve().parent
MUSIC = HERE.parent / 'music'
WAV = MUSIC / 'pipe-polyrhythm.wav'
RATE = 48000
HOP = 240          # 5 ms
STEP = HOP / RATE


def read_song():
    with wave.open(str(WAV), 'rb') as f:
        assert (f.getframerate(), f.getnchannels(), f.getsampwidth(), f.getnframes()) == (RATE, 2, 2, 112*RATE)
        return np.frombuffer(f.readframes(f.getnframes()), '<i2').reshape(-1, 2).astype(float)/32768


def spectra(x, n):
    # Centred windows keep the peaks on the audio clock. Batch transforms
    # to limit memory use even for a long stereo file.
    window = np.hanning(n)
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(x, (n//2, n//2)), n)[::HOP]
    for i in range(0, len(frames), 512):
        yield np.abs(np.fft.rfft(frames[i:i+512] * window, axis=1)) / (n/2)


def envelope(song):
    mono = song.mean(axis=1)
    # A longer time aperture for the low band. A shorter one for the leading
    # edge of percussive transients. The square root keeps bright attacks.
    low = np.concatenate([np.sqrt((s[:, 2:10]**2).sum(axis=1)) for s in spectra(mono, 4096)])
    last = np.zeros((2, 384))
    flux = []
    top = []
    for s in spectra(mono, 1024):
        both = np.vstack((last, np.sqrt(s[:, :384])))
        delta = np.maximum(0, both[2:]-both[:-2])
        flux.extend(delta.sum(axis=1))
        top.extend(delta[:, 64:].sum(axis=1))
        last = both[-2:]
    return low, np.array(flux), np.array(top)


def scale(y):
    return y / np.quantile(y, 0.995)


def peaks(y, minimum=.1, gap=.083):
    # Look for local peaks separately in the two bands. Keep the strongest
    # within each refractory interval.
    test = np.flatnonzero((y[1:-1]>=minimum)&(y[1:-1]>=y[2:])&(y[1:-1]>y[:-2]))+1
    free = np.ones(len(y), dtype=bool)
    ids = []
    r = round(gap / STEP)
    for i in test[np.argsort(-y[test])]:
        if free[i]:
            ids.append(i)
            free[max(i-r+1, 0):i+r] = False
    return sorted(ids)


def onsets(low, flux, high):
    events = []
    for i in peaks(flux):
        # The low band can arrive two film frames AFTER the attack.
        answer = low[i:i+15].max()
        delta = answer - low[max(0, i-15):max(i-2, 1)].mean()
        if answer >= .75 and delta > .12 and flux[i] > .19:
            kind = 'kick'
        elif flux[i] >= .60:
            kind = 'snap'
        elif flux[i] >= .19:
            kind = 'soft'
        else:
            continue
        events.append((i, kind, answer, flux[i], high[i]))

    # Keep the triplet figure in the ending. A quiet step is reserved
    # for a passage with space on both sides. Prefer its clearest note.
    used = []
    for kind in ('kick', 'snap', 'soft'):
        for item in sorted(events, key=lambda a: -a[3]):
            i, k, *_ = item
            if k != kind:
                continue
            if any(abs(i-j)*STEP < (.34 if k=='soft' else .115) for j, *_ in used):
                continue
            used.append(item)
    return sorted(used)


def analyse():
    track = read_song()
    low, flux, high = map(scale, envelope(track))
    marks = onsets(low, flux, high)
    sections = json.loads((MUSIC / 'pipe-polyrhythm.beats.json').read_text())['sectionStarts'] + [112]
    rms = np.sqrt(np.mean(track.reshape(112, -1)**2, axis=1))
    groups = []
    for a,b in zip(sections, sections[1:]):
        here = [(i, k, s, x, top) for i,k,s,x,top in marks if a <= round(i*STEP,3) < b]
        counts = [sum(k==target for _,k,*_ in here) for target in ('kick', 'snap', 'soft')]
        groups.append([a,b,*counts])
        print('%6.2f - %6.2f   K %2d   S %2d   soft %2d' % (a,b,*counts))
        print(' '.join(('K' if k=='kick' else 'S' if k=='snap' else '.') + ('%.3f' % (i*STEP)).rstrip('0').rstrip('.') for i,k,*_ in here))
    # No inferred beats. Each row has an actual audio onset in milliseconds.
    lines = ["'use strict'",'// Generated with python v3/score.py from music/pipe-polyrhythm.wav.',
             '// Section start and end in seconds, low hits, flux-only accents, quiet notes.',
             'const sections = '+json.dumps(groups),
             'const rms = '+json.dumps([round(float(x),4) for x in rms]),
             '// Milliseconds, kind, low response, flux and high band flux.',
             'const score = [']
    for i,k,s,x,top in marks:
        lines.append("  [%d,'%s',%.3f,%.3f,%.3f]," % (i*5,k,s,x,top))
    lines += [']', "if(typeof module!=='undefined')module.exports={sections,rms,score}"]
    return '\n'.join(lines)+'\n'


if __name__ == '__main__':
    import sys
    content = analyse()
    dest = HERE / 'score.js'
    if '--check' in sys.argv:
        assert dest.read_text() == content, 'Score out of date'
    else:
        dest.write_text(content, encoding='utf8')
