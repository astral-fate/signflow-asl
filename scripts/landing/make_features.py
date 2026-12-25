"""Cuts the feature videos on the home page from our screen recordings.
Every clip is a real recording at normal speed. We only crop in and cut out waiting, and each cut says how long the wait was.
Run: python scripts/landing/make_features.py <meeting recording> <its start second>   (recordings live in submission/video/clips, which is not published)"""
import subprocess, sys, pathlib
SRC, OUT = pathlib.Path('submission/video/clips'), pathlib.Path('app/public/features'); FONT = 'C\\:/Windows/Fonts/segoeuib.ttf'
# name: (recording, poster second, [(from, to, crop x, y, width, height)])
P = (1040, 400, 880, 660); PAGE = (320, 200, 1160, 870)
JOBS = {
 'website': ('3_any_website.mp4', 8, [(1.2, 7, 165, 100, 1290, 968), (18.6, 20.2, 165, 100, 1290, 968), (20.2, 25, 560, 390, 900, 675)]),
 'ask': ('2_ask_in_asl.mp4', 14, [(1.8, 3.4, *P), (6.6, 17.4, *P), (17.4, 18.8, *PAGE), (23.6, 29.4, *PAGE)]),
 'call': ('4_follow_a_call.mp4', 11, [(3, 9.5, 180, 105, 1300, 975), (14.6, 16.6, 180, 105, 1300, 975), (22.7, 24.2, 180, 105, 1300, 975), (24.2, 32, 700, 480, 780, 585)]),
 'answer': ('5_answer_in_sign.mp4', 14, [(4.9, 6.2, 1292, 235, 628, 471), (8.1, 18.2, 1292, 235, 628, 471), (18.2, 21, 1292, 385, 628, 471), (24, 30.6, 1292, 385, 628, 471), (30.6, 36.5, 680, 100, 1240, 930)]),
 'pdf': ('6_pdf_to_asl.mp4', 12, [(0.8, 10.6, 370, 90, 1160, 870), (36, 44, 370, 90, 1160, 870), (52.4, 57, 370, 90, 1160, 870)]),
}
def make(name, src, poster, segs):
    f = []; last = None
    for i, (a, b, x, y, w, h) in enumerate(segs):
        s = f'[0:v]trim={a}:{b},setpts=PTS-STARTPTS,crop={w}:{h}:{x}:{y},scale=1040:780:flags=lanczos,setsar=1,fps=30'
        if last is not None and a - last > 1: s += f",drawtext=fontfile='{FONT}':text='Skipped {round(a - last)} seconds':fontsize=26:fontcolor=white:box=1:boxcolor=0x0b1730:boxborderw=14:x=(w-tw)/2:y=28:enable='lt(t,1.5)'"
        f.append(s + f'[v{i}]'); last = b
    f.append(''.join(f'[v{i}]' for i in range(len(segs))) + f'concat=n={len(segs)}:v=1[o]')
    mp4 = OUT/f'{name}.mp4'
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-filter_complex',';'.join(f),'-map','[o]','-an','-c:v','libx264','-crf','26','-preset','slow','-pix_fmt','yuv420p','-movflags','+faststart',str(mp4)], check=True)
    subprocess.run(['ffmpeg','-v','error','-y','-ss',str(poster),'-i',str(mp4),'-frames:v','1','-q:v','4',str(OUT/f'{name}.jpg')], check=True)
    print(name, round(sum(b-a for a, b, *_ in segs), 1), 's', mp4.stat().st_size//1024, 'KB')
if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    for n, (s, p, g) in JOBS.items(): make(n, SRC/s, p, g)
    if len(sys.argv) > 2: t = float(sys.argv[2]); make('meeting', sys.argv[1], 6, [(t, t + 15, 0, 0, 1160, 870)])
