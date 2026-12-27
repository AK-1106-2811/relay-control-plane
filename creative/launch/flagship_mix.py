"""Assemble the 55-second stereo edit using only the In Sync stems and continuation."""
from pathlib import Path
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
from scipy.ndimage import maximum_filter1d, uniform_filter1d

receipts = 'receipts' in sys.argv
short = receipts and 'short' in sys.argv
dest = Path('tmp/receipts' if receipts else 'tmp/flagship')
if short:
    dest = Path('tmp/order51')
    dest.mkdir(parents=True,exist_ok=True)
hz = 48000
def at(t):
    return round(t*hz)

def read(name):
    rate, a = wavfile.read(f'tmp/{name}.wav')
    assert rate == hz and a.shape[1] == 2 and a.dtype == np.int16
    return a/32768.

def fade(samples, left=.015, right=.04):
    a = samples.copy()
    a[:at(left)] *= np.linspace(0,1,at(left))[:,None]
    a[-at(right):] *= np.linspace(1,0,at(right))[:,None]
    return a

def write(name, a):
    assert len(a) == at(51 if short else 55)
    wavfile.write(dest/(name+'.wav'), hz, np.int16(np.clip(a,-.97,.97)*32767))

speech = np.zeros((at(55),2))
def phrase(src, start, end, position, gain=1, tail=.045):
    a = fade(read(src)[at(start):at(end)],.023,tail)
    speech[at(position):at(position)+len(a)] += gain*a

phrase('flagship/voice',0,4.09,0,1.08)
if receipts:
    if not short:
        phrase('receipts/voice',.055,4.21,4.05,1.09)
    phrase('teaser/orch1',6.08,10.29,8.04,.93)
    phrase('receipts/voice',4.34,8.65,12.17,1.09)
    phrase('teaser/orch1',14.39,17.89,16.36,.93)
    phrase('teaser/orch2',.034,8.36,19.86,1.08)
    phrase('teaser/orch2',8.41,11.73,28.16,1.08)
    phrase('receipts/voice',8.94,13.435,31.40,1.09)
    phrase('flagship/voice',12.59,17.95,35.79,1.08)
    # Cut the repeated pickup of "for exactly" in a quiet gap.
    phrase('receipts/voice',13.68,17.949,41.04,1.09)
    phrase('receipts/voice',19.13,20.876,45.309,1.09,tail=.00675)
    phrase('flagship/voice',24.26,28.2,47.22,1.08)
else:
    phrase('teaser/orch1',6.08,17.89,4.05,.93)
    phrase('teaser/orch2',.034,8.36,15.86,1.08)
    phrase('teaser/orch2',8.41,11.73,24.16,1.08)
    phrase('flagship/voice',4.37,17.95,27.49,1.08)
    phrase('flagship/voice',18.09,28.2,41.05,1.08)
phrase('film/ensemble',21.60,22.46,51.01)
phrase('film/ensemble',22.63,26.02,51.61)
if short:
    speech = np.concatenate([speech[:at(4.04)], speech[at(8.04):]])
speech = sosfilt(butter(2,75,fs=hz,btype='highpass',output='sos'),speech,axis=0)
power = np.sqrt(np.maximum(0,uniform_filter1d(speech[:,0]**2,at(.115))))[:,None]
speech *= 4.75/np.maximum(1,power/.032)**.64
write('dialogue',speech)

# Extend the original instrumental by 32 beats, removing two on the logo turn.
score = read('teaser/orchScore')
score[at(37.70):at(39.59)] += .56*fade(score[at(35.99):at(37.88)],.1,.27)
def splice(src, t, jump, length=.28):
    a,b = at(t),at(t+length)
    w = .5-.5*np.cos(np.linspace(0,np.pi,b-a))[:,None]
    join = src[a:b]*(1-w)+src[a+at(jump):b+at(jump)]*w
    return np.concatenate([src[:a],join,src[b+at(jump):]])

score = splice(splice(score,3.63,1),29.70,-16)
# Leave space for the consequence before the comparison returns to tempo.
score *= np.interp(np.arange(len(score))/hz,[0,29.65,30.1,33,33.25,35.36,35.84,55],
                   [1,1,.67,.67,.31,.31,1,1])[:,None]
if short:
    score = splice(score,3.68,4,.30)
fx = np.zeros_like(score)
foley = read('film/fx')
def cues(times, start, end, gain, pan, lead, *, absolute=False):
    for i,t in enumerate(times):
        if receipts and not absolute:
            if 4.05 <= t < 27.5:
                if not short:
                    t += 4
            elif 27.5 <= t < 35:
                continue
        if short and t >= 31:
            t -= 4
        a = fade(foley[at(start):at(end)],.006,.045)*gain
        p = (-1)**i*pan
        x = at(max(0,t-lead))
        fx[x:x+len(a)] += a*np.array([1-p,1+p])

if receipts:
    # The copy, paste and inbox clicks use absolute times.
    if not short:
        cues([5.17,6.15,7.18],3.90,4.29,.87,.21,.11,absolute=True)
    cues([31.84,32.44,33.86,34.91],6.04,6.77,.60,.26,.16,absolute=True)
cues([.18,1.94,3.99,5.08,8.07,10.62,12.5,15.62,19.9,21.67,22.93,24.2,27.41,
      29.96,31.66,33.15,35.61,38.33,41.14,44.12,47.29,50.86],0,1.29,.18,.33,.37)
cues([.3,.52,.74,.99,1.92,2.98,4.15,5.15,5.61,5.93,6.2,6.54,8.44,10.82,12.75,
      14.52,16.52,17.25,18.31,20.33,21.3,21.92,22.39,23.46,24.8,25.5,26.24,27.91,
      28.62,30.41,31.39,32.28,33.22,34.87,36.37,36.84,38.61,39.86,41.76,42.38,43.2,
      44.49,44.82,45.21,45.74,46.23,47.63,48.6,49.4,50.13,51.91,53.34],6.04,6.77,.45,.23,.16)
cues([7.49,13.1,17.25,21.3,23.5,26.23,28.88,32.4,38.61,39.86,43.96,46.23,48.6,50.12],
     3.90,4.29,1.05,.12,.11)
cues([1.91,4.08,5.79,8.47,10.68,12.61,15.88,18.21,20.3,21.94,23.5,26.24,28.62,30.46,
      31.71,33.17,36.02,38.6,39.87,42.49,46.23,48.6,50.15,51.47],9.82,10.9,.53,.14,.19)
cues([2.11,5.91,12.1,17.32,22.61,25.27,28.63,36.7,40.02,46.37,50.22],1.95,2.78,.44,.2,0)
duck = uniform_filter1d(maximum_filter1d(np.minimum(1,power[:,0]*55),at(.23)),at(.18))
mix = fade(speech+score*(1.28-.50*duck[:,None])+fx,.008,.15)
peak = maximum_filter1d(np.max(abs(mix),axis=1),at(.07))
mix *= np.minimum(1.25,.85/(uniform_filter1d(peak,at(.03))+.001))[:,None]
write('mix',mix)
print('Stereo master',len(mix)/hz,'s. Peak and RMS',np.max(abs(mix)),np.std(mix))
