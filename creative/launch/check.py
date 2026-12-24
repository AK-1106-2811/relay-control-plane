"""Check the compressed 60 fps master, including a full decode and QR scan."""
from pathlib import Path
import io, sys
import subprocess
import imageio_ffmpeg
from PIL import Image
import zxingcpp
import numpy as np

video=Path(sys.argv[1]) if len(sys.argv)>1 else Path('output/launch/Relay-Once.mp4')
duration=29 if video.stem.endswith('-29s') else 25
assert video.stat().st_size>10000
ff=imageio_ffmpeg.get_ffmpeg_exe()
def run(*args,seek=None):
    start=[] if seek is None else ['-ss',str(seek)]
    return subprocess.run([ff,'-hide_banner','-xerror',*start,'-i',str(video),*args],
                          check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)

decoded=run('-v','info','-af','ebur128=peak=true','-f','null','-').stderr.decode(errors='replace')
for line in decoded.splitlines():
    if line.strip().startswith(('Stream #0:', 'Duration:', 'I:', 'Peak:')):
        print(line.strip())
assert all(x in decoded for x in ['1920x1080','60 fps','48000 Hz','stereo',f'00:00:{duration}.00','h264','aac'])
# Small frames allow per-frame checks without retaining the uncompressed master.
frames=run('-an','-vf','scale=96:54','-pix_fmt','gray','-f','rawvideo','-').stdout
a=np.frombuffer(frames,np.uint8).reshape(-1,54,96)
assert len(a)==duration*60
assert a.std(axis=(1,2)).min()>5
delta=np.abs(np.diff(a.astype(np.int16),axis=0)).mean(axis=(1,2))
print('Decoded frames',len(a),'largest mean luma step',delta.max(),'at',delta.argmax()/60)
assert np.all(delta>0)
for second in [duration-3.05,duration-2,duration-.1]:
    png=run('-frames:v','1','-f','image2pipe','-c:v','png','-',seek=second).stdout
    frame=Image.open(io.BytesIO(png))
    for w in [1920,960]:
        code=zxingcpp.read_barcode(frame.resize((w,w*9//16)))
        assert code and code.text=='https://relay-agent-demo.akhilesh-r-3612.chatgpt.site/'
    print('QR decoded at',second,'at full and half resolution')
print('Export passed')
