from pathlib import Path
import math, subprocess, json
from PIL import Image, ImageDraw
import imageio_ffmpeg

OUT = Path(__file__).resolve().parent
W, H, FPS, N = 1080, 1920, 30, 90
src = Image.open(OUT / 'generated-cutout.png').convert('RGBA')
if src.getextrema()[3][0] == 255:
    raise RuntimeError('Generated cutout has no transparency')
box = src.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
src = src.crop(box).resize((440,513), Image.Resampling.LANCZOS)
cx, cy = 546, 424.5
still = Image.new('RGBA', (W,H))
still.alpha_composite(src, (326,168))
still.save(OUT / 'product-original-position.png')
src.save(OUT / 'product-cutout.png')
ff = imageio_ffmpeg.get_ffmpeg_exe()
common = [ff,'-y','-v','error','-f','rawvideo','-pix_fmt','rgba','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an']
mov = subprocess.Popen(common + ['-c:v','prores_ks','-profile:v','4','-pix_fmt','yuva444p10le','-alpha_bits','16',str(OUT/'product-pulse-transparent.mov')], stdin=subprocess.PIPE)
preview = subprocess.Popen(common + ['-c:v','libx264','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/'preview.mp4')], stdin=subprocess.PIPE)
checker = Image.new('RGBA',(W,H),(50,52,58,255))
d = ImageDraw.Draw(checker)
for y in range(0,H,60):
    for x in range(0,W,60):
        if (x//60+y//60)%2: d.rectangle((x,y,x+59,y+59),fill=(62,64,70,255))
thumbs=[]
for i in range(N):
    t=i/FPS
    scale = 1 + .19*math.sin(2*math.pi*1.25*t)*(.5+.5*math.cos(math.pi*t/2.4)) if t<2.4 else 1
    sw, sh=round(440*scale),round(513*scale)
    frame=Image.new('RGBA',(W,H))
    frame.alpha_composite(src.resize((sw,sh),Image.Resampling.LANCZOS),(round(cx-sw/2),round(cy-sh/2)))
    mov.stdin.write(frame.tobytes())
    pv=Image.alpha_composite(checker,frame)
    preview.stdin.write(pv.tobytes())
    if i%3==0: thumbs.append(pv.resize((324,576),Image.Resampling.LANCZOS).convert('RGB'))
for p in [mov,preview]:
    p.stdin.close()
    if p.wait()!=0: raise RuntimeError('Video encode failed')
thumbs[0].save(OUT/'preview.gif',save_all=True,append_images=thumbs[1:],duration=100,loop=0)
Image.alpha_composite(checker,still).resize((540,960)).convert('RGB').save(OUT/'preview-final.jpg')
(OUT/'animation-settings.json').write_text(json.dumps({'canvas':[W,H],'fps':FPS,'duration_seconds':3,'final_bbox':[326,168,766,681],'final_hold_seconds':0.6,'background':'transparent','codec':'ProRes 4444'},indent=2))
print('Created transparent MOV, MP4 preview, GIF preview and PNGs')
