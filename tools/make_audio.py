#!/usr/bin/env python3
"""Generates every sound effect and music track used by WORLDBREAKER.

All audio is synthesized from scratch (no samples), so it is original and covered
by the project's MIT license. Requires numpy, scipy and ffmpeg.

    python3 tools/make_audio.py            # writes assets/audio/*.ogg and *.mp3
"""
import os
import subprocess
import tempfile

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, lfilter

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'audio')
rng = np.random.default_rng(7)


# ------------------------------------------------------------------ primitives

def t_axis(dur):
    return np.arange(int(SR * dur)) / SR


def env(n, a=0.005, d=0.1, s=0.0, r=0.05, hold=0.0):
    """ADSR envelope over n samples."""
    a_n, d_n, r_n, h_n = int(a * SR), int(d * SR), int(r * SR), int(hold * SR)
    e = np.zeros(n)
    i = 0
    seg = min(a_n, n - i)
    e[i:i + seg] = np.linspace(0, 1, seg, endpoint=False) if seg > 0 else 0
    i += seg
    seg = min(d_n, n - i)
    if seg > 0:
        e[i:i + seg] = np.linspace(1, s, seg, endpoint=False)
    i += seg
    seg = min(h_n, n - i)
    if seg > 0:
        e[i:i + seg] = s
    i += seg
    rest = n - i
    if rest > 0:
        tail = min(r_n, rest)
        e[i:i + rest - tail] = s
        e[n - tail:] = np.linspace(s, 0, tail) if tail > 0 else 0
    return e


def osc(freq, dur, wave='sine', phase=0.0):
    t = t_axis(dur)
    if np.isscalar(freq):
        ph = 2 * np.pi * freq * t + phase
    else:
        ph = 2 * np.pi * np.cumsum(freq) / SR + phase
    if wave == 'sine':
        return np.sin(ph)
    if wave == 'square':
        return np.sign(np.sin(ph)) * 0.6
    if wave == 'saw':
        return 2 * ((ph / (2 * np.pi)) % 1) - 1
    if wave == 'tri':
        return 2 * np.abs(2 * ((ph / (2 * np.pi)) % 1) - 1) - 1
    raise ValueError(wave)


def noise(dur):
    return rng.uniform(-1, 1, int(SR * dur))


def lp(x, f, order=2):
    b, a = butter(order, min(f, SR / 2 - 100) / (SR / 2), 'low')
    return lfilter(b, a, x)


def hp(x, f, order=2):
    b, a = butter(order, f / (SR / 2), 'high')
    return lfilter(b, a, x)


def bp(x, lo, hi, order=2):
    b, a = butter(order, [lo / (SR / 2), min(hi, SR / 2 - 100) / (SR / 2)], 'band')
    return lfilter(b, a, x)


def sweep(f0, f1, dur, curve='exp'):
    t = np.linspace(0, 1, int(SR * dur))
    if curve == 'exp':
        return f0 * (f1 / f0) ** t
    return f0 + (f1 - f0) * t


def echo(x, delay=0.12, fb=0.35, mix=0.35, n=5):
    d = int(delay * SR)
    out = np.concatenate([x, np.zeros(d * n)])
    wet = np.zeros_like(out)
    for k in range(1, n + 1):
        wet[d * k:d * k + len(x)] += x * (fb ** k)
    return out + wet * mix


def reverb(x, mix=0.25):
    out = x.copy()
    for delay, g in [(0.029, 0.5), (0.037, 0.45), (0.051, 0.4), (0.067, 0.33), (0.083, 0.28)]:
        out = out + mix * echo(x, delay, 0.55, g, 6)[:len(out)] if len(out) else out
    return out


def mix(*parts):
    n = max(len(p) for p in parts)
    out = np.zeros(n)
    for p in parts:
        out[:len(p)] += p
    return out


def at(x, offset, total):
    out = np.zeros(total)
    i = int(offset * SR)
    if i >= total:
        return out
    seg = x[:total - i]
    out[i:i + len(seg)] += seg
    return out


def norm(x, peak=0.9):
    m = np.max(np.abs(x)) or 1
    return x / m * peak


def soft_clip(x, drive=1.5):
    return np.tanh(x * drive) / np.tanh(drive)


def write(name, x, fmt='ogg', peak=0.9):
    x = norm(x, peak)
    fade = min(len(x), int(0.01 * SR))
    x[-fade:] *= np.linspace(1, 0, fade)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        wavfile.write(f.name, SR, (x * 32767).astype(np.int16))
        tmp = f.name
    path = os.path.join(OUT, f'{name}.{fmt}')
    codec = ['-c:a', 'libvorbis', '-q:a', '4'] if fmt == 'ogg' else ['-c:a', 'libmp3lame', '-b:a', '112k']
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-ac', '1', *codec, path], check=True)
    os.unlink(tmp)


def note(n):
    """MIDI note number -> Hz."""
    return 440.0 * 2 ** ((n - 69) / 12)


NOTES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def nn(s):
    """'C4', 'F#3', 'Bb2' -> midi number."""
    base = NOTES[s[0]]
    rest = s[1:]
    if rest.startswith('#'):
        base += 1
        rest = rest[1:]
    elif rest.startswith('b'):
        base -= 1
        rest = rest[1:]
    return 12 * (int(rest) + 1) + base


# ------------------------------------------------------------------ instruments

def kick(dur=0.45, f0=150, f1=42):
    f = sweep(f0, f1, dur)
    return osc(f, dur) * env(int(SR * dur), 0.001, dur * 0.9, 0, 0.05) + lp(noise(dur), 900) * env(int(SR * dur), 0.001, 0.02) * 0.4


def snare(dur=0.3):
    n = hp(noise(dur), 1200) * env(int(SR * dur), 0.001, 0.18, 0, 0.05)
    body = osc(190, dur) * env(int(SR * dur), 0.001, 0.07)
    return n * 0.9 + body * 0.5


def hat(dur=0.08, open_=False):
    d = 0.3 if open_ else dur
    return hp(noise(d), 7000) * env(int(SR * d), 0.001, d * 0.8, 0, 0.02) * 0.45


def tom(f=110, dur=0.5):
    return osc(sweep(f * 1.6, f, dur), dur) * env(int(SR * dur), 0.001, dur * 0.8) + lp(noise(dur), 600) * env(int(SR * dur), 0.001, 0.04) * 0.3


def timpani(f=65, dur=1.6):
    x = sum(osc(f * k, dur, 'sine') * (0.6 / k) for k in (1, 1.5, 2.0))
    return lp(x + noise(dur) * 0.05, 900) * env(int(SR * dur), 0.002, dur, 0, 0.2)


def crash(dur=2.0):
    return hp(noise(dur), 4000) * env(int(SR * dur), 0.002, dur, 0, 0.2) * 0.5


def bass(f, dur, wave='saw', cutoff=500):
    x = osc(f, dur, wave) + osc(f / 2, dur, 'sine') * 0.6
    return lp(x, cutoff) * env(int(SR * dur), 0.005, 0.15, 0.7, 0.05)


def brass(f, dur, bright=2200):
    n = int(SR * dur)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.5 * t_axis(dur))
    x = osc(f * vib, dur, 'saw') + osc(f * 1.003 * vib, dur, 'saw') * 0.8
    e = env(n, 0.04, 0.2, 0.8, 0.08)
    cutoff_env = np.clip(e, 0.2, 1)
    # time-varying filter approximation: blend two filters
    return (lp(x, bright) * cutoff_env + lp(x, bright * 0.35) * (1 - cutoff_env)) * e


def pluck(f, dur, wave='tri'):
    return lp(osc(f, dur, wave), 3000) * env(int(SR * dur), 0.002, dur * 0.7, 0, 0.05)


def bell(f, dur=1.2):
    x = osc(f, dur) + osc(f * 2.76, dur) * 0.35 + osc(f * 5.4, dur) * 0.15
    return x * env(int(SR * dur), 0.002, dur, 0, 0.1)


def pad(freqs, dur, wave='saw', cutoff=1400, attack=0.4):
    x = np.zeros(int(SR * dur))
    for f in freqs:
        for det in (0.997, 1.0, 1.004):
            x += osc(f * det, dur, wave) * 0.3
    return lp(x, cutoff) * env(int(SR * dur), attack, 0.3, 0.8, 0.4)


def choir(freqs, dur):
    x = np.zeros(int(SR * dur))
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5 * t_axis(dur))
    for f in freqs:
        x += osc(f * vib, dur, 'saw') * 0.3 + osc(f * 1.005 * vib, dur, 'saw') * 0.3
    # 'ah' formants
    y = bp(x, 650, 1100) * 1.0 + bp(x, 1000, 1500) * 0.6 + bp(x, 2400, 2900) * 0.25
    return y * env(int(SR * dur), 0.25, 0.3, 0.85, 0.3)


# ------------------------------------------------------------------ sound effects

def sfx():
    S = {}
    # Titan smash — deep thump + crunchy rubble
    d = 0.7
    S['smash'] = mix(kick(0.5, 120, 35) * 1.2, lp(noise(d), 1800) * env(int(SR * d), 0.001, 0.35) * 0.7,
                     bp(noise(d), 300, 1200) * env(int(SR * d), 0.02, 0.4) * 0.5)
    # crystal shatter — bright chimes + glassy noise
    d = 1.2
    chimes = sum(at(bell(f, 0.9) * 0.4, i * 0.03, int(SR * d)) for i, f in enumerate([1760, 2349, 2637, 3520, 3136]))
    S['shatter'] = mix(chimes, hp(noise(0.5), 3500) * env(int(SR * 0.5), 0.001, 0.4) * 0.6, kick(0.3, 200, 60) * 0.4)
    # pickup — rising blip
    d = 0.25
    S['pickup'] = osc(sweep(400, 1200, d), d, 'tri') * env(int(SR * d), 0.005, 0.2) + bell(1600, 0.25) * 0.3
    # throw — whoosh
    d = 0.45
    S['throw'] = bp(noise(d), 400, 3000) * np.sin(np.linspace(0, np.pi, int(SR * d))) ** 2 * 1.2
    # heavy impact on the boss
    d = 0.9
    S['impact'] = mix(kick(0.6, 100, 30) * 1.4, lp(noise(d), 2500) * env(int(SR * d), 0.001, 0.3) * 0.8,
                      osc(sweep(300, 80, 0.4), 0.4, 'square') * env(int(SR * 0.4), 0.001, 0.3) * 0.3)
    # armour crack / break
    d = 0.5
    S['armour_crack'] = mix(hp(noise(d), 1500) * env(int(SR * d), 0.001, 0.12) * 1.2, osc(820, d, 'square') * env(int(SR * d), 0.001, 0.08) * 0.3, kick(0.3, 180, 70) * 0.5)
    d = 1.3
    S['armour_break'] = mix(kick(0.7, 90, 28) * 1.3, hp(noise(d), 1200) * env(int(SR * d), 0.001, 0.9) * 0.8,
                            sum(at(bell(f, 0.8) * 0.25, i * 0.05, int(SR * d)) for i, f in enumerate([523, 659, 784, 1046])))
    # transformations
    d = 0.6
    S['transform_titan'] = mix(osc(sweep(60, 160, d), d, 'saw') * env(int(SR * d), 0.01, 0.5) * 0.6, lp(noise(d), 800) * env(int(SR * d), 0.01, 0.4) * 0.6, kick(0.4, 90, 40) * 0.8)
    zap = osc(sweep(300, 2400, 0.4), 0.4, 'square') * env(int(SR * 0.4), 0.002, 0.35) * 0.4
    S['transform_volt'] = mix(zap, hp(noise(0.5), 4000) * env(int(SR * 0.5), 0.001, 0.4) * 0.4 * (np.sin(np.arange(int(SR * 0.5)) / SR * 2 * np.pi * 30) > 0))
    S['transform_bloom'] = sum(at(bell(f, 0.9) * 0.5, i * 0.06, int(SR * 1.1)) for i, f in enumerate([784, 988, 1175, 1568]))
    # parry — electric shield
    d = 0.4
    S['parry'] = mix(osc(sweep(900, 500, d), d, 'saw') * env(int(SR * d), 0.002, 0.3) * 0.4, hp(noise(d), 3000) * env(int(SR * d), 0.001, 0.25) * 0.5)
    # PERFECT reflection — the most satisfying sound: bright chord + zap + bass hit
    d = 1.6
    chord = sum(bell(note(n), 1.4) * 0.35 for n in (72, 76, 79, 84, 88))
    S['perfect'] = mix(chord, osc(sweep(2400, 300, 0.35), 0.35, 'square') * env(int(SR * 0.35), 0.001, 0.3) * 0.5,
                       kick(0.5, 160, 40) * 1.0, hp(noise(0.3), 5000) * env(int(SR * 0.3), 0.001, 0.2) * 0.4)
    S['perfect'] = reverb(S['perfect'], 0.3)
    # absorb — soft rising zap
    d = 0.35
    S['absorb'] = osc(sweep(500, 1500, d), d, 'tri') * env(int(SR * d), 0.005, 0.3) * 0.7 + hp(noise(d), 6000) * env(int(SR * d), 0.001, 0.1) * 0.2
    # purify — shimmer wash
    d = 1.4
    shimmer = sum(osc(f, d) * 0.2 for f in (880, 1108, 1318, 1760))
    S['purify'] = reverb(mix(shimmer * env(int(SR * d), 0.05, 1.2), hp(noise(d), 5000) * env(int(SR * d), 0.2, 1.0) * 0.25), 0.3)
    # seed bomb ready
    S['seed'] = sum(at(pluck(f, 0.4) * 0.6, i * 0.08, int(SR * 0.7)) for i, f in enumerate([523, 784, 1046]))

    # roars — layered growl with formant movement
    def roar(dur, base, rough=1.0):
        n = int(SR * dur)
        t = t_axis(dur)
        f = base * (1 + 0.15 * np.sin(2 * np.pi * 0.8 * t)) * np.linspace(1.1, 0.85, n)
        src = osc(f, dur, 'saw') + osc(f * 1.01, dur, 'saw') + noise(dur) * 0.9 * rough
        am = 1 + 0.5 * np.sin(2 * np.pi * 28 * t)
        y = (bp(src, 200, 900) * 1.2 + bp(src, 900, 2200) * 0.5) * am
        return soft_clip(y * env(n, 0.12, 0.3, 0.8, dur * 0.4), 2.5)
    # A deep monster roar: a low throat (saw + sub-octave) through two moving vowel formants,
    # a slow gravelly flutter, chest-rattling rumble underneath, high end rolled off (no buzz).
    def beast(dur, base, seed=0):
        rng = np.random.default_rng(seed)
        n = int(SR * dur)
        t = t_axis(dur)
        contour = np.interp(t / dur, [0, 0.18, 0.55, 1], [0.8, 1.15, 1.0, 0.7])
        f = base * contour * (1 + 0.04 * np.sin(2 * np.pi * 5.5 * t))
        throat = osc(f, dur, 'saw') + osc(f * 0.5, dur, 'saw') * 0.8 + osc(f * 1.007, dur, 'saw') * 0.6
        rasp = lp(rng.standard_normal(n), 1800) * 0.9
        flutter = 0.65 + 0.35 * np.abs(np.sin(2 * np.pi * (9 + 3 * contour) * t))  # slow, growly — not a buzz
        src = (throat + rasp) * flutter
        f1 = bp(src, 180, 420) * 1.3  # 'aw' vowel moving towards 'oh'
        f2 = bp(src, 520, 1100) * np.interp(t / dur, [0, 0.3, 1], [0.4, 0.8, 0.3])
        rumble = lp(rng.standard_normal(n), 120) * 2.2 + osc(base * 0.5, dur) * 0.5
        y = lp(f1 + f2, 2400) + rumble * 0.6
        return soft_clip(y * env(n, 0.18, 0.4, 0.85, dur * 0.45), 2.0)
    S['roar'] = reverb(beast(1.9, 55, 1), 0.35)
    S['roar_big'] = reverb(mix(beast(3.0, 42, 2), beast(3.0, 63, 3) * 0.55, kick(1.2, 60, 25) * 0.8), 0.4)
    S['stomp'] = mix(kick(0.5, 80, 30) * 1.3, lp(noise(0.4), 400) * env(int(SR * 0.4), 0.001, 0.3) * 0.5)
    d = 1.8
    S['slam'] = reverb(mix(kick(1.0, 70, 22) * 1.6, lp(noise(d), 1200) * env(int(SR * d), 0.001, 1.2) * 0.9, timpani(45, 1.6) * 0.8), 0.2)
    # warnings
    S['warn'] = mix(*(at(osc(988, 0.12, 'square') * env(int(SR * 0.12), 0.002, 0.1) * 0.5, i * 0.16, int(SR * 0.5)) for i in range(3)))
    d = 0.6
    S['projectile'] = osc(sweep(1200, 400, d), d, 'saw') * env(int(SR * d), 0.01, 0.5) * 0.4 + bp(noise(d), 800, 3000) * env(int(SR * d), 0.01, 0.5) * 0.3
    d = 1.2
    S['charge'] = mix(lp(noise(d), 600) * env(int(SR * d), 0.1, 1.0) * 1.2, osc(sweep(50, 90, d), d, 'saw') * env(int(SR * d), 0.1, 1.0) * 0.4)
    d = 0.9
    S['swoosh'] = bp(noise(d), 200, 1500) * np.sin(np.linspace(0, np.pi, int(SR * d))) ** 1.5 * 1.3
    d = 1.6
    S['breath'] = mix(bp(noise(d), 150, 900) * env(int(SR * d), 0.2, 1.2, 0.5, 0.3), osc(sweep(70, 50, d), d, 'saw') * env(int(SR * d), 0.2, 1.2) * 0.3)
    # player feedback
    d = 0.45
    S['hurt'] = mix(osc(sweep(400, 150, d), d, 'square') * env(int(SR * d), 0.002, 0.4) * 0.5, kick(0.3, 140, 60) * 0.6)
    S['heal'] = sum(at(bell(f, 0.6) * 0.5, i * 0.07, int(SR * 0.9)) for i, f in enumerate([659, 880, 1318]))
    S['shard'] = mix(bell(1568, 0.5) * 0.6, at(bell(2093, 0.5) * 0.5, 0.06, int(SR * 0.6)))
    d = 1.4
    S['shield_up'] = reverb(osc(sweep(150, 600, d), d, 'saw') * env(int(SR * d), 0.3, 1.0) * 0.4 + sum(osc(f, d) * 0.15 for f in (300, 450, 600)) * env(int(SR * d), 0.3, 1.0), 0.3)
    d = 1.5
    S['shield_break'] = mix(S['armour_break'] * 0.8, sum(at(bell(f, 1.2) * 0.3, i * 0.04, int(SR * d)) for i, f in enumerate([1318, 1567, 2093, 2637])))
    d = 0.7
    S['discharge'] = mix(osc(sweep(200, 3000, 0.25), 0.25, 'square') * 0.4, at(hp(noise(0.5), 2000) * env(int(SR * 0.5), 0.001, 0.4) * 0.7, 0.2, int(SR * d)), at(kick(0.4, 150, 50), 0.2, int(SR * d)))
    d = 3.0
    S['pulse_charge'] = osc(sweep(60, 500, d), d, 'saw') * env(int(SR * d), 1.5, 1.0, 0.8, 0.5) * 0.5 + lp(noise(d), 400) * np.linspace(0, 1, int(SR * d)) * 0.5
    d = 2.5
    S['explosion'] = reverb(mix(kick(1.2, 60, 20) * 1.8, lp(noise(d), 3000) * env(int(SR * d), 0.001, 2.0) * 1.0, timpani(40, 2.0)), 0.3)
    # ---- Moki: a small stone hero. Thuddy footsteps, effort grunts, a cheer.
    def voice(dur, f0, f1, formants, breath=0.25, seed=0):
        rng = np.random.default_rng(seed)
        n = int(SR * dur)
        f = np.geomspace(f0, f1, n)
        src = osc(f, dur, 'saw') * 0.8 + rng.standard_normal(n) * breath
        y = sum(bp(src, lo, hi) * g for lo, hi, g in formants)
        return lp(y, 3500) * env(n, 0.01, dur * 0.6, 0.0, dur * 0.3)
    d = 0.22
    S['moki_step'] = mix(kick(d, 130, 55) * 0.9, lp(noise(d), 700) * env(int(SR * d), 0.001, 0.12) * 0.5, bp(noise(d), 1500, 4000) * env(int(SR * d), 0.001, 0.05) * 0.12)
    S['moki_hup'] = mix(voice(0.2, 210, 160, [(450, 900, 1.0), (1000, 1800, 0.5)], 0.3, 4), bp(noise(0.15), 300, 1500) * env(int(SR * 0.15), 0.001, 0.1) * 0.3)
    S['moki_jump'] = mix(voice(0.16, 230, 290, [(500, 1000, 1.0), (1200, 2200, 0.4)], 0.25, 5) * 0.8, bp(noise(0.3), 300, 1800) * np.sin(np.linspace(0, np.pi, int(SR * 0.3))) * 0.4)
    S['moki_hurt'] = mix(voice(0.32, 240, 130, [(400, 800, 1.0), (900, 1600, 0.6)], 0.4, 6), hp(noise(0.12), 1800) * env(int(SR * 0.12), 0.001, 0.08) * 0.5, kick(0.25, 110, 50) * 0.5)
    d = 1.6
    cheer = mix(voice(0.75, 200, 330, [(600, 1100, 1.0), (1300, 2400, 0.6)], 0.2, 7) * 1.2,
                *(at(bell(f, 1.0) * 0.35, 0.35 + i * 0.09, int(SR * d)) for i, f in enumerate([1047, 1319, 1568, 2093])))
    S['moki_cheer'] = reverb(cheer, 0.25)
    # victory sting: brass fanfare + choir + bells + timpani
    d = 3.6
    sting = mix(at(choir([note(nn('C4')), note(nn('E4')), note(nn('G4')), note(nn('C5'))], 2.6) * 0.6, 0.66, int(SR * d)),
                *(at(bell(note(nn(x)), 1.4) * 0.25, 0.7 + i * 0.1, int(SR * d)) for i, x in enumerate(['C6', 'E6', 'G6', 'C7'])),
                at(brass(note(nn('C4')), 0.25), 0, int(SR * d)), at(brass(note(nn('E4')), 0.25), 0.22, int(SR * d)),
                at(brass(note(nn('G4')), 0.25), 0.44, int(SR * d)), at(pad([note(nn('C4')), note(nn('E4')), note(nn('G4')), note(nn('C5'))], 2.2, 'saw', 2500, 0.02), 0.66, int(SR * d)),
                at(timpani(65, 2), 0.66, int(SR * d)), at(crash(2.2), 0.66, int(SR * d)))
    S['victory'] = reverb(sting, 0.35)
    d = 2.2
    S['defeat'] = reverb(mix(at(brass(note(nn('G3')), 0.5), 0, int(SR * d)), at(brass(note(nn('Eb3')), 0.5), 0.45, int(SR * d)),
                             at(brass(note(nn('C3')), 1.2), 0.9, int(SR * d)), at(timpani(50, 1.3), 0.9, int(SR * d))), 0.3)
    S['start'] = mix(kick(0.6, 100, 30), at(brass(note(nn('D4')), 0.3), 0.0, int(SR * 0.8)), at(brass(note(nn('A4')), 0.5), 0.15, int(SR * 0.8)))
    d = 0.4
    S['clank'] = mix(osc(1400, d, 'square') * env(int(SR * d), 0.001, 0.15) * 0.3, osc(2100, d) * env(int(SR * d), 0.001, 0.25) * 0.4, hp(noise(d), 2000) * env(int(SR * d), 0.001, 0.05) * 0.5)
    # molten wall erupting: deep rumble + lava crackle
    d = 1.4
    crackle = hp(noise(d), 2500) * (rng.uniform(0, 1, int(SR * d)) > 0.985) * 3.0
    S['wall_rise'] = mix(lp(noise(d), 220) * env(int(SR * d), 0.15, 1.0, 0.4, 0.3) * 1.6, osc(sweep(45, 70, d), d, 'saw') * env(int(SR * d), 0.2, 1.0) * 0.4, crackle * env(int(SR * d), 0.05, 1.2))
    # rolling magma ball: heavy rumble with a rotation pulse
    d = 2.6
    t = t_axis(d)
    S['roll'] = lp(noise(d), 160) * (0.6 + 0.4 * np.sin(2 * np.pi * 5 * t)) * env(int(SR * d), 0.2, 2.0, 0.6, 0.4) * 1.8 + osc(38, d) * env(int(SR * d), 0.2, 2.2) * 0.5
    # tearing a chunk out of the floor: crunch + rising stone pop
    d = 0.7
    S['extract'] = mix(kick(0.45, 110, 38) * 1.1, bp(noise(d), 500, 2500) * env(int(SR * d), 0.001, 0.25) * 0.9, at(osc(sweep(180, 420, 0.2), 0.2, 'tri') * env(int(SR * 0.2), 0.01, 0.18) * 0.4, 0.12, int(SR * d)))
    # a metallic clang layered into the perfect reflection
    clang = sum(osc(f, 1.2) * a for f, a in [(523, 0.5), (1397, 0.35), (2093, 0.25), (3203, 0.15)]) * env(int(SR * 1.2), 0.001, 1.1)
    S['perfect'] = mix(S['perfect'], clang * 0.8)
    for k in ('transform_bloom', 'seed', 'shield_up', 'shield_break', 'swoosh'):
        S.pop(k, None)
    for k, x in S.items():
        if k in EXTERNAL:
            continue  # replaced by licensed recordings (see README credits)
        write(k, x, 'ogg', 0.85)
    print(f'{len(S)} sound effects')


# ------------------------------------------------------------------ music

def render_track(bpm, bars, layers, beats_per_bar=4, tail=0.0):
    beat = 60 / bpm
    total = int(SR * (bars * beats_per_bar * beat + tail))
    out = np.zeros(total)
    for fn in layers:
        fn(out, beat)
    return out


def place(out, x, t, gain=1.0):
    i = int(t * SR)
    if i >= len(out):
        return
    seg = x[:len(out) - i]
    out[i:i + len(seg)] += seg * gain


def loop_fix(x, xfade=0.02):
    """Wrap the tail of a loop into its start so it loops seamlessly."""
    return x


def music_title():
    bpm, bars = 84, 8
    chords = [['C3', 'G3', 'E4', 'B4'], ['A2', 'E3', 'C4', 'G4'], ['F2', 'C3', 'A3', 'E4'], ['G2', 'D3', 'B3', 'F#4']] * 2
    arp = ['E5', 'G5', 'B5', 'G5', 'C5', 'E5', 'G5', 'E5', 'A4', 'C5', 'E5', 'C5', 'F#4', 'A4', 'D5', 'A4'] * 2

    def pads(out, beat):
        for i, c in enumerate(chords):
            place(out, pad([note(nn(n)) for n in c], beat * 4.2, 'tri', 1800, 0.8), i * beat * 4, 0.35)

    def bells(out, beat):
        for i, n in enumerate(arp):
            place(out, bell(note(nn(n)), 1.2), i * beat, 0.22)
    return reverb(render_track(bpm, bars, [pads, bells]), 0.25)


def drum_pattern(out, beat, bars, kick_steps, snare_steps, hat_steps, steps=16, gain=1.0, toms=None):
    step = beat / 4
    for b in range(bars):
        base = b * steps * step
        for s in kick_steps:
            place(out, kick(), base + s * step, 0.9 * gain)
        for s in snare_steps:
            place(out, snare(), base + s * step, 0.6 * gain)
        for s in hat_steps:
            place(out, hat(), base + s * step, 0.35 * gain)
        if toms and b % 4 == 3:
            for i, s in enumerate(toms):
                place(out, tom(140 - i * 20), base + s * step, 0.6 * gain)


def music_phase1():
    bpm, bars = 120, 16
    prog = ['D2', 'D2', 'Bb1', 'C2'] * 4
    mel = [('D4', 0, 1), ('F4', 1, 0.5), ('G4', 1.5, 0.5), ('A4', 2, 1.5), ('C5', 3.5, 0.5),
           ('A4', 4, 1), ('G4', 5, 1), ('F4', 6, 1), ('E4', 7, 1),
           ('D4', 8, 1), ('F4', 9, 0.5), ('G4', 9.5, 0.5), ('A4', 10, 1), ('D5', 11, 1),
           ('C5', 12, 1.5), ('A4', 13.5, 0.5), ('G4', 14, 1), ('A4', 15, 1)]

    def drums(out, beat):
        drum_pattern(out, beat, bars, [0, 6, 8, 11], [4, 12], range(0, 16, 2), toms=[12, 13, 14, 15])

    def bassline(out, beat):
        for i, n in enumerate(prog):
            f = note(nn(n))
            for k in range(8):
                place(out, bass(f * (2 if k in (3, 7) else 1), beat * 0.45, 'saw', 700), i * beat * 4 + k * beat * 0.5, 0.5)

    def stabs(out, beat):
        chords = {'D2': ['D4', 'F4', 'A4'], 'Bb1': ['D4', 'F4', 'Bb4'], 'C2': ['E4', 'G4', 'C5']}
        for i, n in enumerate(prog):
            for off in (0, 1.5, 3):
                for c in chords[n]:
                    place(out, brass(note(nn(c)), beat * 0.4, 2600), i * beat * 4 + off * beat, 0.12)

    def melody(out, beat):
        for rep in (0, 16):
            for n, s, d in mel:
                place(out, brass(note(nn(n)), beat * d * 0.95, 3200), (rep + s) * beat * 2, 0.22)
    return reverb(soft_clip(render_track(bpm, bars, [drums, bassline, stabs, melody]) * 0.8, 1.2), 0.15)


def music_phase2():
    bpm, bars = 140, 16
    prog = ['E2', 'C2', 'D2', 'B1'] * 4
    chordmap = {'E2': ['E3', 'G3', 'B3', 'E4'], 'C2': ['C3', 'E3', 'G3', 'C4'], 'D2': ['D3', 'F#3', 'A3', 'D4'], 'B1': ['B2', 'D#3', 'F#3', 'B3']}

    def drums(out, beat):
        drum_pattern(out, beat, bars, [0, 3, 6, 8, 10, 14], [4, 12], range(16), toms=[10, 12, 14, 15])

    def bassline(out, beat):
        for i, n in enumerate(prog):
            f = note(nn(n))
            for k in range(16):
                place(out, bass(f * (2 if k % 4 == 2 else 1), beat * 0.22, 'square', 900), i * beat * 4 + k * beat * 0.25, 0.4)

    def strings(out, beat):
        for i, n in enumerate(prog):
            notes = chordmap[n]
            for k in range(16):
                f = note(nn(notes[k % 4]) + 12)
                place(out, pluck(f, beat * 0.3, 'saw'), i * beat * 4 + k * beat * 0.25, 0.15)

    def lead(out, beat):
        mel = ['B4', 'E5', 'G5', 'F#5', 'E5', 'D5', 'E5', 'B4', 'C5', 'E5', 'G5', 'E5', 'D5', 'F#5', 'A5', 'F#5']
        for rep in range(2):
            for i, n in enumerate(mel):
                place(out, brass(note(nn(n)), beat * 1.9, 3500), (rep * 32 + i * 2) * beat, 0.16)

    def pads_(out, beat):
        for i, n in enumerate(prog):
            place(out, pad([note(nn(c)) for c in chordmap[n]], beat * 4.1, 'saw', 1200, 0.2), i * beat * 4, 0.18)
    return reverb(soft_clip(render_track(bpm, bars, [drums, bassline, strings, lead, pads_]) * 0.8, 1.3), 0.15)


def music_phase3():
    bpm, bars = 150, 16
    prog = ['C2', 'Ab1', 'Bb1', 'G1'] * 4
    chordmap = {'C2': ['C3', 'Eb3', 'G3'], 'Ab1': ['Ab2', 'C3', 'Eb3'], 'Bb1': ['Bb2', 'D3', 'F3'], 'G1': ['G2', 'B2', 'D3']}

    def drums(out, beat):
        drum_pattern(out, beat, bars, [0, 2, 6, 8, 10, 11, 14], [4, 12], range(0, 16, 2), gain=1.1, toms=[8, 10, 12, 13, 14, 15])
        for b in range(0, bars, 4):
            place(out, timpani(note(nn('C2')), 1.8), b * beat * 4, 0.6)
            place(out, crash(1.8), b * beat * 4, 0.5)

    def bassline(out, beat):
        for i, n in enumerate(prog):
            f = note(nn(n))
            for k in range(8):
                place(out, bass(f, beat * 0.45, 'saw', 600), i * beat * 4 + k * beat * 0.5, 0.55)

    def choirs(out, beat):
        for i, n in enumerate(prog):
            place(out, choir([note(nn(c) + 12) for c in chordmap[n]], beat * 4.1), i * beat * 4, 0.5)

    def horns(out, beat):
        mel = [('G4', 0, 3), ('Ab4', 3, 1), ('G4', 4, 2), ('F4', 6, 2), ('Eb4', 8, 3), ('D4', 11, 1), ('C4', 12, 4)]
        for rep in (0, 32):
            for n, s, d in mel:
                place(out, brass(note(nn(n)), beat * d * 0.95, 2400), (rep + s * 2) * beat, 0.28)
    return reverb(soft_clip(render_track(bpm, bars, [drums, bassline, choirs, horns]) * 0.8, 1.4), 0.2)


def music_pulse():
    bpm, bars = 72, 6

    def heartbeat(out, beat):
        for b in range(bars * 4):
            place(out, kick(0.35, 70, 35), b * beat, 0.9)
            place(out, kick(0.3, 60, 30), b * beat + 0.22, 0.6)

    def drone(out, beat):
        d = bars * 4 * beat
        f = sweep(note(nn('C2')), note(nn('C3')), d)
        x = osc(f, d, 'saw') + osc(f * 1.5, d, 'saw') * 0.5
        trem = 0.6 + 0.4 * np.sin(2 * np.pi * np.linspace(2, 9, int(SR * d)) * t_axis(d))
        place(out, lp(x, 900) * trem * np.linspace(0.3, 1, int(SR * d)), 0, 0.3)
        place(out, choir([note(nn('C4')), note(nn('Eb4')), note(nn('G4'))], d), 0, 0.25)
    return reverb(render_track(bpm, bars, [heartbeat, drone]), 0.2)


def music_victory():
    bpm = 116
    beat = 60 / bpm
    total = int(SR * 16)
    out = np.zeros(total)
    fan = [('C4', 0, 0.5), ('E4', 0.5, 0.5), ('G4', 1, 0.5), ('C5', 1.5, 2.5), ('B4', 4, 0.5), ('C5', 4.5, 0.5), ('D5', 5, 1),
           ('E5', 6, 2), ('D5', 8, 1), ('C5', 9, 1), ('A4', 10, 1), ('B4', 11, 1), ('C5', 12, 4)]
    for n, s, d in fan:
        place(out, brass(note(nn(n)), beat * d, 3200), s * beat, 0.35)
        place(out, brass(note(nn(n) - 12), beat * d, 2000), s * beat, 0.18)
    chords = [(['C3', 'G3', 'E4'], 0), (['F3', 'A3', 'C4'], 4), (['G3', 'B3', 'D4'], 8), (['C3', 'G3', 'C4', 'E4'], 12)]
    for c, s in chords:
        place(out, pad([note(nn(x)) for x in c], beat * 4.3 if s < 12 else beat * 7, 'saw', 2200, 0.1), s * beat, 0.28)
        place(out, timpani(note(nn(c[0])) / 2, 1.5), s * beat, 0.5)
    for i in range(0, 12):
        place(out, snare(0.15), i * beat, 0.2)
        place(out, hat(), i * beat + beat / 2, 0.3)
    place(out, crash(3), 12 * beat, 0.6)
    for i, n in enumerate(['C6', 'E6', 'G6', 'C7', 'G6', 'E6', 'C6', 'G5']):
        place(out, bell(note(nn(n)), 1.5), 12 * beat + i * beat * 0.25, 0.12)
    # a heroic choir under the whole fanfare, and rippling harp arpeggios
    for c, s in chords:
        place(out, choir([note(nn(x)) + 0 for x in c], beat * (4.2 if s < 12 else 7)), s * beat, 0.3)
    arps = [['C4', 'E4', 'G4', 'C5'], ['F4', 'A4', 'C5', 'F5'], ['G4', 'B4', 'D5', 'G5'], ['C5', 'E5', 'G5', 'C6']]
    for bar, a in enumerate(arps):
        for i in range(16 if bar < 3 else 8):
            place(out, pluck(note(nn(a[i % 4])), 0.6), (bar * 4 + i * 0.25) * beat, 0.13)
    # timpani roll into the final chord
    for i in range(8):
        place(out, timpani(65, 0.5), (11 + i * 0.125) * beat, 0.12 + i * 0.03)
    return reverb(out, 0.35)


def wrap_loop(x, seconds):
    """Fold everything past the loop point (reverb tails) back onto the start so the loop is seamless."""
    n = int(SR * seconds)
    out = x[:n].copy()
    tail = x[n:]
    out[:min(len(tail), n)] += tail[:n]
    return out


LOOPS = {'title': (84, 8), 'phase1': (120, 16), 'phase2': (150, 16), 'pulse': (72, 6)}


# files supplied by the team from Pixabay: never overwrite them
EXTERNAL = {'moki_hup', 'moki_hurt', 'moki_heavy', 'music_phase1', 'music_phase2', 'music_victory'}


def main():
    os.makedirs(OUT, exist_ok=True)
    sfx()
    # phase II uses the choir/brass 'Worldbreaker' theme
    for name, fn in [('title', music_title), ('phase1', music_phase1), ('phase2', music_phase3),
                     ('pulse', music_pulse), ('victory', music_victory)]:
        if f'music_{name}' in EXTERNAL:
            continue
        x = fn()
        if name in LOOPS:
            bpm, bars = LOOPS[name]
            x = wrap_loop(x, bars * 4 * 60 / bpm)
        write(f'music_{name}', x, 'mp3', 0.8)
        print('music', name, round(len(x) / SR, 1), 's')


if __name__ == '__main__':
    main()
