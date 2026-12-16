from film import *
from pathlib import Path
root=Path('website/public')
for f,name in [(1,'arena'),(176,'plan'),(268,'stand'),(367,'block'),(601,'left'),(642,'center'),(683,'right')]:
 still(f).save(root/(name+'.webp'),quality=92)
for (a,b,h),name in zip(moves,['rise','zoom','approach','dive']):
 p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-s','1920x1080','-pix_fmt','rgb24','-r','32','-i','-','-vf','scale=1440:810,format=yuv420p','-crf','18','-preset','fast','-movflags','+faststart',str(root/(name+'.mp4'))],stdin=subprocess.PIPE)
 for f in range(a,b+1):p.stdin.write(base(f).tobytes())
 p.stdin.close();assert p.wait()==0
