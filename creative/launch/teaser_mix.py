"""30-second mix from original Sound takes. All edits are in seconds."""
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
from scipy.ndimage import maximum_filter1d,uniform_filter1d

dest=Path('tmp/teaser')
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
speech=fade(narr[:at(30)])
speech=sosfilt(butter(2,75,fs=hz,btype='highpass',output='sos'),speech,axis=0)
power=np.sqrt(np.maximum(0,uniform_filter1d(speech[:,0]**2,at(.115))))[:,None]
speech*=4.75/np.maximum(1,power/.032)**.64
write('dialogue',speech)
# Cut the vocal pickup from the original score, then reprise two bars.
w=fade(np.ones_like(score[:at(.86)]),.06,.09)
score[at(.82):at(1.68)]=score[:at(.86)]*w+score[at(.82):at(1.68)]*(1-w)
cut=at(15.96)
score=np.concatenate([np.zeros((hz,2)),score[:cut],score[cut-at(4):]])
j=cut+hz
n=at(.03)
score[j:j+n]+=(score[j+at(4):j+at(4)+n]-score[j:j+n])*np.linspace(1,0,n)[:,None]
fx=np.zeros_like(score)
def cue(s,e,d,gain,pan=0):
    a=fade(foley[at(s):at(e)],.006,.045)*gain
    fx[at(d):at(d)+len(a)]+=a*np.array([1-pan,1+pan])
for i,d in enumerate([1.17,2.63,4.28,5.81,7.67,9.26,10.95,13.16,14.47,15.81,18.52,20.77,23.92,25.93]):
    cue(0,1.29,d,.24,.25*(-1)**i)
for d in [.19,.49,.80,1.08,2.11,3.41,5.91,7.68,8.72,10.03,11.08,13.06,15.62,17.03,19.10,21.04,22.58,23.52,26.09,27.37,28.65]:
    cue(6.04,6.77,d-.16,.79)
for d in [11.03,13.03,19.04,20.52,24.48,26.10]:
    cue(3.90,4.29,d-.11,1.7)
for d in [1.89,5.86,8.42,12.98,15.55,19.02,21.07,23.53,27.24]:
    cue(9.82,10.9,d-.19,.69)
for d in [3.19,7.44,14.61,22.28]:
    cue(1.95,2.78,d,.70)
duck=uniform_filter1d(maximum_filter1d(np.minimum(1,power[:,0]*55),at(.23)),at(.18))
mix=fade(speech+score*(.79-.29*duck[:,None])+fx,.008,.15)
peak=maximum_filter1d(np.max(abs(mix),axis=1),at(.07))
mix*=np.minimum(1.25,.87/(uniform_filter1d(peak,at(.03))+.001))[:,None]
write('mix',mix)
print('Mix',len(mix)/hz,'seconds. Peak and RMS',np.max(abs(mix)),np.std(mix))
