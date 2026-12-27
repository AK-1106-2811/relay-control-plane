"""40-second social master. Cue points are in seconds at 48 kHz."""
from pathlib import Path
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
from scipy.ndimage import maximum_filter1d,uniform_filter1d

direct='direct' in sys.argv
dest=Path('tmp/direct' if direct else 'tmp/conductor')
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
score=read('teaser/orchScore')
foley=read('film/fx')
speech=np.zeros((at(40),2))
def phrase(name,start,end,position,gain=1):
    line=fade(read(name)[at(start):at(end)],.025,.055)
    speech[at(position):at(position)+len(line)]+=gain*line
if direct:
    # Keep the natural pause after "repo" and the pickup into "With Relay".
    phrase('teaser/orch1',.084,3.185,0,.93)
    phrase('teaser/orch1',6.075,18.,6.043,.93)
else:
    phrase('teaser/orch1',.032,18.,0,.93)
phrase('teaser/orch2',.034,17.89,17.98,1.08)
phrase('film/ensemble',21.55,22.46,35.79)
phrase('film/ensemble',22.63,26.12,36.49)
speech=sosfilt(butter(2,75,fs=hz,btype='highpass',output='sos'),speech,axis=0)
power=np.sqrt(np.maximum(0,uniform_filter1d(speech[:,0]**2,at(.115))))[:,None]
speech*=4.75/np.maximum(1,power/.032)**.64
write('dialogue',np.concatenate([speech[:at(3.10)],speech[at(6.10):]]) if direct else speech)
fx=np.zeros_like(score)
def cue(s,e,d,gain,pan=0):
    if direct and 2.8<=d<4.99:return
    a=fade(foley[at(s):at(e)],.006,.045)*gain
    fx[at(d):at(d)+len(a)]+=a*np.array([1-pan,1+pan])
# Stereo movement follows the signal through each handoff.
for i,d in enumerate([.0,1.73,2.86,4.99,6.24,9.47,12.12,13.96,16.95,19.83,21.58,23.33,24.48,25.98,29.15,32.39,34.94]):
    cue(0,1.29,d,.19,.31*(-1)**i)
for i,d in enumerate([.12,.50,.76,1,1.5,2.24,2.88,3.5,4.,4.38,4.62,5,6.52,7.14,7.52,8,8.52,8.76,9.14,9.5,
                      10.52,11.52,12,12.9,13.52,14.5,16.62,17,18.54,19.12,19.76,20.52,21.14,22.52,23.52,24.52,25.12,
                      26.52,27.04,27.54,28.3,28.92,29.52,30.50,31.,31.5,32.5,33.5,34.38,34.62,35.12,36.75,38.25]):
    cue(6.04,6.77,max(0,d-.16),.47,.22*(-1)**i)
for d in [5.05,9.12,15.12,19.76,20.52,23.5,28.45,32.99,34.88]:
    if direct and d==5.05:continue
    cue(3.90,4.29,d-.11,1.18)
for d in [1.26,2.36,6.04,7.76,10.58,12.91,14.59,18.06,20.52,22.32,24.39,25.75,28.55,30.12,32.98,34.96,36.12]:
    cue(9.82,10.9,d-.19,.57)
for d in [2.24,5.3,8.10,14.1,19.42,24.74,27.51,31.05,35.26]:
    cue(1.95,2.78,d,.49)
# Echo the ending glockenspiel under the second half of the tagline.
score[at(37.70):at(39.59)]+=.56*fade(score[at(35.99):at(37.88)],.10,.27)
duck=uniform_filter1d(maximum_filter1d(np.minimum(1,power[:,0]*55),at(.23)),at(.18))
bed=score*(1.28-.50*duck[:,None])+fx
if direct:
    # Crossfade instrumental stems only, in time with the new downbeat.
    a,b=at(2.48),at(2.82)
    w=.5-.5*np.cos(np.linspace(0,np.pi,b-a))[:,None]
    bridge=bed[a:b]*(1-w)+bed[a+at(3):b+at(3)]*w
    bed=np.concatenate([bed[:a],bridge,bed[b+at(3):]])
    speech=np.concatenate([speech[:at(3.10)],speech[at(6.10):]])
mix=fade(speech+bed,.008,.15)
peak=maximum_filter1d(np.max(abs(mix),axis=1),at(.07))
mix*=np.minimum(1.25,.87/(uniform_filter1d(peak,at(.03))+.001))[:,None]
write('mix',mix)
print('Mix',len(mix)/hz,'seconds. Peak and RMS',np.max(abs(mix)),np.std(mix))
