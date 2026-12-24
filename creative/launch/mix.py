"""Conform the three recorded stems to the 25 second picture edit."""
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter,sosfilt
from scipy.ndimage import uniform_filter1d,maximum_filter1d

base=Path('tmp/film')
rate=48000
def read(name):
    r,a=wavfile.read(base/(name+'.wav'))
    assert r==rate and a.shape[1]==2
    return a.astype('float64')/32768
def at(s): return round(s*rate)
def fade(a,l=.012,r=.035):
    a=a.copy()
    a[:at(l)]*=np.linspace(0,1,at(l))[:,None]
    a[-at(r):]*=np.linspace(1,0,at(r))[:,None]
    return a

score,vo,foley=map(read,['score','voice','fx'])
# Replace the stray spoken pickup with the first clean instrumental figure.
patch=score[:at(.86)].copy()
weight=fade(np.ones_like(patch),.06,.09)
score[at(.82):at(1.68)]=patch*weight+score[at(.82):at(1.68)]*(1-weight)
speech=np.zeros_like(score)
# Source in, source out, destination in. Preserve the breaths inside phrases.
edits=[(.13,1.51,.075),(1.69,3.08,1.48),(3.25,4.83,3.05),(5.18,6.91,4.94),
       (7.11,9.79,6.91),(10.09,12.03,9.63),(12.15,13.57,11.68),
       (13.70,15.03,13.22),(15.31,18.32,14.87),(18.59,20.94,18.04),
       (21.39,22.28,20.92),(22.55,24.94,21.94)]
for start,end,dst in edits:
    clip=fade(vo[at(start):at(end)],.025,.065)
    speech[at(dst):at(dst)+len(clip)]=clip
speech=sosfilt(butter(2,72,fs=rate,btype='high',output='sos'),speech,axis=0)
power=np.sqrt(np.maximum(0,uniform_filter1d(speech[:,0]**2,at(.115))))[:,None]
speech*=4.65/np.maximum(1,power/.032)**.64
fx=np.zeros_like(score)
def cue(s,e,d,gain,pan=0):
    a=fade(foley[at(s):at(e)],.006,.04)*gain
    fx[at(d):at(d)+len(a)]+=a*np.array([1-pan,1+pan])
for d,g,p in [(1.01,.21,-.32),(4.42,.18,.2),(6.25,.33,.16),(8.97,.23,-.2),(14.42,.2,0),(19.96,.33,0)]:
    cue(0,1.32,d,g,p)
cue(1.94,2.9,2.45,.63)
cue(9.81,10.85,3.82,.6)
cue(9.81,10.85,5.78,.56)
cue(3.9,4.32,8.93,1.5)
cue(3.9,4.32,10.91,1.7)
cue(3.9,4.32,13.39,1.7)
cue(3.9,4.32,13.73,1.5)
cue(6.02,6.8,14.33,1.03)
cue(1.94,2.31,16.44,.50)
cue(6.02,6.8,17.33,.84)
cue(9.81,10.85,20.85,.86)
cue(6.02,6.8,23.87,.66)
duck=uniform_filter1d(maximum_filter1d(np.minimum(1,power[:,0]*55),at(.23)),at(.18))
bed=score*(.78-.28*duck[:,None])
mix=fade(speech+bed+fx,.008,.15)
peak=maximum_filter1d(np.max(abs(mix),axis=1),at(.07))
mix*=np.minimum(1.25,.87/(uniform_filter1d(peak,at(.03))+.001))[:,None]
print('peak, RMS',np.max(abs(mix)),np.std(mix))
wavfile.write(base/'mix.wav',rate,np.int16(np.clip(mix,-.965,.965)*32767))
