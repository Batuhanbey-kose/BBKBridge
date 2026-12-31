"""BBKBridge Windows build: python build.py [all|ui|android|windows]"""
from pathlib import Path
from PIL import Image, ImageDraw
import ctypes, ctypes.wintypes as w, os, secrets, shutil, subprocess, sys, zipfile

root = Path(__file__).resolve().parent
os.chdir(root)
out = root / 'out'
dist = out / 'release'
local = Path(os.environ['LOCALAPPDATA'])
sdk = Path(os.environ.get('ANDROID_SDK_ROOT') or os.environ.get('ANDROID_HOME') or local / 'Android/Sdk')
bt = sdk / 'build-tools/35.0.0'
android = sdk / 'platforms/android-36/android.jar'
jdk = Path(os.environ.get('JAVA_HOME') or 'C:/Program Files/Android/Android Studio/jbr') / 'bin'
products = ['Bridge']
cpu = '-XX:ActiveProcessorCount=3'
def run(*cmd,env=None):
    subprocess.run([str(x) for x in cmd],check=True,env=env)

def icons(name):
    n=1024
    paint = Image.new('RGB',(1,n))
    start,end=((103,251,211),(35,196,183))
    for i in range(n):
        paint.putpixel((0,i),tuple(a+(b-a)*i//n for a,b in zip(start,end)))
    img=paint.resize((n,n))
    mask=Image.new('L',(n,n))
    ImageDraw.Draw(mask).rounded_rectangle((0,0,n-1,n-1),radius=245,fill=255)
    img.putalpha(mask)
    draw=ImageDraw.Draw(img)
    def line(points,stroke,width=5):
        pts=[(x*16,y*16) for x,y in points]
        draw.line(pts,stroke,width=width*16,joint='curve')
        for x,y in pts:
            r=width*8
            draw.ellipse((x-r,y-r,x+r,y+r),fill=stroke)
    ink='#0a2935'
    line([(14,24),(49,24)],ink)
    line([(40,15),(49,24),(40,33)],ink)
    line([(50,40),(15,40)],ink)
    line([(24,31),(15,40),(24,49)],ink)
    img.save(out/f'{name}.ico',sizes=[(i,i) for i in [16,24,32,48,64,128,256]])
    img.resize((512,512),Image.Resampling.LANCZOS).save(out/f'{name}.png')
    for dpi,size in [('mdpi',48),('hdpi',72),('xhdpi',96),('xxhdpi',144),('xxxhdpi',192)]:
        p=out/name/'res'/f'mipmap-{dpi}'
        p.mkdir(parents=True,exist_ok=True)
        img.resize((size,size),Image.Resampling.LANCZOS).save(p/'launcher.png')

# The release signing key stays outside the project. Protect the password with
# the current Windows account; never echo it or pass it on the command line.
class Blob(ctypes.Structure):
    _fields_=[('size',w.DWORD),('data',ctypes.POINTER(w.BYTE))]

def dpapi(data,protect):
    crypto=ctypes.windll.crypt32
    raw=(w.BYTE*len(data)).from_buffer_copy(data)
    source,result=Blob(len(data),raw),Blob()
    fn=crypto.CryptProtectData if protect else crypto.CryptUnprotectData
    if not fn(ctypes.byref(source),None,None,None,None,1,ctypes.byref(result)):
        raise ctypes.WinError()
    try:return ctypes.string_at(result.data,result.size)
    finally:ctypes.windll.kernel32.LocalFree(result.data)

def signer():
    keys=local/'BBK/Signing'
    keys.mkdir(parents=True,exist_ok=True)
    key=keys/'duo-release.p12'
    secret=keys/'duo-release.dpapi'
    if not secret.exists():
        if key.exists():raise RuntimeError('Mevcut anahtarın parola dosyası bulunamadı.')
        with secret.open('xb') as f:f.write(dpapi(secrets.token_urlsafe(40).encode('ascii'),True))
    env={**os.environ,'BBK_APK_PASS':dpapi(secret.read_bytes(),False).decode('ascii')}
    if not key.exists():
        run(jdk/'keytool.exe','-genkeypair','-keystore',key,'-storetype','PKCS12','-storepass:env','BBK_APK_PASS',
            '-keypass:env','BBK_APK_PASS','-alias','bbk-duo','-keyalg','RSA','-keysize','3072',
            '-validity','10950','-dname','CN=BBK Duo, O=BBK, C=TR','-noprompt',env=env)
    return key,env

def apk(name,signing):
    key,env=signing
    d=out/name
    src=Path('android')/name
    for sub in ('classes','dex','assets'):
        if (d/sub).exists():shutil.rmtree(d/sub)
        (d/sub).mkdir()
    for page in ['app.html','viewer.html']:
        shutil.copyfile(d/page,d/'assets'/page)
    run(jdk/'javac.exe','-J'+cpu,'--release','8','-Xlint:-options','-encoding','UTF-8','-cp',android,
        '-d',d/'classes','android/MainActivity.java',*src.glob('*.java'))
    run(jdk/'jar.exe','--create','--file',d/'code.jar','-C',d/'classes','.')
    run(jdk/'java.exe',cpu,'-cp',bt/'lib/d8.jar','com.android.tools.r8.D8','--min-api','29','--release',
        '--lib',android,'--output',d/'dex',d/'code.jar')
    run(bt/'aapt2.exe','compile','--dir',d/'res','-o',d/'resources.zip')
    run(bt/'aapt2.exe','link','-o',d/'unsigned.apk','-I',android,'--manifest',src/'AndroidManifest.xml',
        '-A',d/'assets','--min-sdk-version','29','--target-sdk-version','36',d/'resources.zip')
    with zipfile.ZipFile(d/'unsigned.apk','a',zipfile.ZIP_DEFLATED) as z:
        z.write(d/'dex/classes.dex','classes.dex')
    run(bt/'zipalign.exe','-f','4',d/'unsigned.apk',d/'aligned.apk')
    target=dist/f'BBK{name}.apk'
    tool=[jdk/'java.exe',cpu,'-jar',bt/'lib/apksigner.jar']
    run(*tool,'sign','--ks',key,'--ks-key-alias','bbk-duo','--ks-pass','env:BBK_APK_PASS',
        '--v4-signing-enabled','false','--out',target,d/'aligned.apk',env=env)
    run(*tool,'verify','--verbose',target)
    run(bt/'zipalign.exe','-c','4',target)
    print(target,flush=True)

def windows(name):
    env={**os.environ,'DOTNET_CLI_TELEMETRY_OPTOUT':'1','DOTNET_PROCESSOR_COUNT':'4'}
    run('dotnet','publish',f'win/{name}/{name}.csproj','-c','Release','-r','win-x64','--self-contained','true',
        '-o',out/name/'publish','--nologo','-v','minimal',env=env)
    binary=f'BBK{name}.exe'
    shutil.copyfile(out/name/'publish'/binary,dist/binary)

if __name__=='__main__':
    task=sys.argv[1] if len(sys.argv)>1 else 'all'
    if task not in ['all','ui','windows','android']:raise SystemExit(__doc__)
    dist.mkdir(parents=True,exist_ok=True)
    if task in ['all','ui']:
        for name in products:icons(name)
        run('node.exe','build-ui.mjs')
    if task in ['all','android']:
        signing=signer()
        for name in products:apk(name,signing)
    if task in ['all','windows']:
        for name in products:windows(name)
