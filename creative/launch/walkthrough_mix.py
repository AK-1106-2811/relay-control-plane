"""45-second mix from original Sound takes. All edits are in seconds."""
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
from scipy.ndimage import maximum_filter1d,uniform_filter1d

dest=Path('tmp/teaser45')
dest.mkdir(exist_ok=True,parents=True)
hz=48000
def at(t): return round(t*hz)
def read(name):
    rate,a=wavfile.read(f'tmp/{name}.wav')
    assert rate==hz and a.shape[1]==2
    return a/32768.
def fade(a,left=.014,right=.04):
    b=a.copy()
    b[:at(left)]*=np.linspace(0,1,at(left))[:,None]
    b[-at(right):]*=np.linspace(1,0,at(right))[:,None]
    return b
def write(name,a):
    wavfile.write(dest/(name+'.wav'),hz,np.int16(np.clip(a,-.968,.968)*32767))
narr=read('teaser/coordination')
score=read('film/score')
foley=read('film/fx')
speech=np.zeros((at(45),2))
def phrase(src,start,end,position,gain=1):
    line=fade(src[at(start):at(end)],.035,.07)
    speech[at(position):at(position)+len(line)]+=gain*line
phrase(narr,0,4.88,0)
phrase(read('teaser/walk0'),0,16.82,5.02,1.26)
# Use the earlier clean reading of "when it's free".
phrase(read('film/ensemble'),7.09,9.65,22.48,1.09)
phrase(read('teaser/walk1'),0,15.25,25.65,1.29)
phrase(narr,26.69,29.92,41.15)
speech=sosfilt(butter(2,75,fs=hz,btype='highpass',output='sos'),speech,axis=0)
power=np.sqrt(np.maximum(0,uniform_filter1d(speech[:,0]**2,at(.115))))[:,None]
speech*=4.75/np.maximum(1,power/.032)**.64
write('dialogue',speech)
# Cut the vocal pickup from the original score, then rearrange its 120 BPM phrases.
w=fade(np.ones_like(score[:at(.86)]),.06,.09)
score[at(.82):at(1.68)]=score[:at(.86)]*w+score[at(.82):at(1.68)]*(1-w)
# Reprise the lighter verse under the first explanation and build into the test.
bed=np.zeros_like(speech)
for src,dst,length in [(0,0,11.96),(3.96,11.96,8),(11.96,19.96,4),(3.96,23.96,8),(11.96,31.96,13.04)]:
    n=at(.042) if dst else 0
    take=score[at(src)-n:at(src)+at(length)].copy()
    if n:
        w=np.linspace(0,1,n)[:,None]
        take[:n]=take[:n]*w+bed[at(dst)-n:at(dst)]*(1-w)
    bed[at(dst)-n:at(dst)+at(length)]=take
score=bed
tone=sosfilt(butter(2,1350,fs=hz,output='sos'),score,axis=0)
curve=np.interp(np.arange(len(score))/hz,[0,4,9,10,15,18,23,25,26,29,32,38,41],[.4,.1,.13,.72,.61,.34,0,.23,.86,.45,0,.10,0])[:,None]
score+=(tone-score)*curve
fx=np.zeros_like(score)
def cue(s,e,d,gain,pan=0):
    a=fade(foley[at(s):at(e)],.006,.045)*gain
    fx[at(d):at(d)+len(a)]+=a*np.array([1-pan,1+pan])
for i,d in enumerate([1.25,4.32,8.11,15.29,19.00,21.56,23.35,24.99,27.51,31.19,34.04,37.91,40.32]):
    cue(0,1.29,d,.165,.22*(-1)**i)
for d in [.21,.7,2.08,5.56,7.01,9.66,12.43,13.80,17.94,21.07,24.52,26.32,29.11,30.42,32.21,34.13,36.64,37.61,40.16,42.01,43.06]:
    cue(6.04,6.77,d-.16,.54)
for d in [18.99,21.12,32.06,33.94,38.70,40.28]:
    cue(3.90,4.29,d-.11,1.08)
for d in [3.46,5.37,9.04,15.87,22.45,24.54,26.08,28.80,32.37,34.26,38.66,42.02]:
    cue(9.82,10.9,d-.19,.53)
for d in [6.4,12.0,28.58,35.54]:
    cue(1.95,2.78,d,.45)
duck=uniform_filter1d(maximum_filter1d(np.minimum(1,power[:,0]*55),at(.23)),at(.18))
mix=fade(speech+score*(.71-.28*duck[:,None])+fx,.008,.15)
peak=maximum_filter1d(np.max(abs(mix),axis=1),at(.07))
mix*=np.minimum(1.25,.87/(uniform_filter1d(peak,at(.03))+.001))[:,None]
write('mix',mix)
print('Mix',len(mix)/hz,'seconds. Peak and RMS',np.max(abs(mix)),np.std(mix))
