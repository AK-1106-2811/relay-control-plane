"""40-second social master. Cue points are in seconds at 48 kHz."""
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
from scipy.ndimage import maximum_filter1d,uniform_filter1d

dest=Path('tmp/premiere')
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
score=read('teaser/premMusic')
foley=read('film/fx')
speech=np.zeros((at(40),2))
def phrase(name,start,end,position,gain=1):
    line=fade(read(name)[at(start):at(end)],.025,.055)
    speech[at(position):at(position)+len(line)]+=gain*line
phrase('teaser/prem1',.095,13.83,0)
phrase('teaser/prem3',0,9.95,13.93)
phrase('teaser/prem2',5.93,17.88,23.93)
phrase('film/ensemble',21.55,22.46,35.79)
phrase('film/ensemble',22.63,26.12,36.49)
speech=sosfilt(butter(2,75,fs=hz,btype='highpass',output='sos'),speech,axis=0)
power=np.sqrt(np.maximum(0,uniform_filter1d(speech[:,0]**2,at(.115))))[:,None]
speech*=4.75/np.maximum(1,power/.032)**.64
write('dialogue',speech)
fx=np.zeros_like(score)
def cue(s,e,d,gain,pan=0):
    a=fade(foley[at(s):at(e)],.006,.045)*gain
    fx[at(d):at(d)+len(a)]+=a*np.array([1-pan,1+pan])
for i,d in enumerate([.91,2.42,3.92,7.27,9.36,12.93,17.81,19.43,20.98,23.31,24.99,27.40,29.27,32.48,34.91]):
    cue(0,1.29,d,.19,.28*(-1)**i)
for i,d in enumerate([.38,.76,1.76,2.26,3.12,5.24,6.88,8.5,9.25,10.5,11.74,12,12.24,12.50,14.24,15.12,16.25,18.74,20.74,21.74,22.5,23.24,24.25,24.76,26.25,26.75,28.24,29.25,30.75,31.5,32.25,33.75,34.5,36.78,38.24]):
    cue(6.04,6.77,d-.16,.55,.13*(-1)**i)
for d in [3.5,19.88,22.88,28,29.12,33,34.48]:
    cue(3.90,4.29,d-.11,1.19)
for d in [.76,3.52,5.52,6.92,8.02,10.05,14,16.12,20.98,23,25.78,28,29.25,32.25,34.53,36.24]:
    cue(9.82,10.9,d-.19,.62)
for d in [2.12,7.47,11.6,20.04,25.74,35.6]:
    cue(1.95,2.78,d,.46)
duck=uniform_filter1d(maximum_filter1d(np.minimum(1,power[:,0]*55),at(.23)),at(.18))
mix=fade(speech+score*(.74-.31*duck[:,None])+fx,.008,.15)
peak=maximum_filter1d(np.max(abs(mix),axis=1),at(.07))
mix*=np.minimum(1.25,.87/(uniform_filter1d(peak,at(.03))+.001))[:,None]
write('mix',mix)
print('Mix',len(mix)/hz,'seconds. Peak and RMS',np.max(abs(mix)),np.std(mix))
