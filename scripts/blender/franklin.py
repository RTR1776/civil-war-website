"""Build Franklin's original field models and title plate with Blender 5.x.

blender -b --factory-startup -t 6 --python-exit-code 1 -P scripts/blender/franklin.py -- models
blender -b --factory-startup -t 6 --python-exit-code 1 -P scripts/blender/franklin.py -- cover
Use "studio" for the editable figure study and "stubble" for the meadow.
Add --draft after "cover" for a small test render. No external source art.
"""
from math import cos, sin, pi, exp, sqrt
from pathlib import Path
from random import Random
import sys
import bpy
from mathutils import Vector, Euler

OUT = Path(__file__).resolve().parents[2] / 'public' / 'field'
OUT.mkdir(exist_ok=True)
ARGS = sys.argv[sys.argv.index('--') + 1:]
DRAFT = '--draft' in ARGS
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rng = Random(1864)
rand = rng.uniform
choice = rng.choice
V = Vector
TAU = 2 * pi
INK, BOOT, STRAP, BRASS = 0x211c19, 0x302622, 0x4b3426, 0xb99154
BARK, SUNWOOD, SHALE = 0x574539, 0x947356, 0x605850


class Model:
    """Build one indexed mesh per instanced asset. Local forward +X, up +Z."""
    def __init__(self):
        self.v, self.faces, self.colors, self.flat = [], [], [], []

        self.part, self.parts = 0, []

    def add(self, vertices, faces, color, smooth=True):
        first = len(self.v)
        self.v.extend(vertices)
        if self.part:
            self.parts.extend([self.part] * (len(self.v) - first))
        self.colors.extend([color] * (len(self.v) - first))
        for face in faces:
            if not smooth:
                self.flat.append(len(self.faces))
            self.faces.append(tuple(i + first for i in face))

    def finish(self, name):
        data = bpy.data.meshes.new(name)
        data.from_pydata(self.v, [], self.faces)
        data.update()
        data.shade_smooth()
        for i in self.flat:
            data.polygons[i].use_smooth = False
        attr = data.color_attributes.new(name="Pigment", type='BYTE_COLOR', domain='POINT')
        colors = {}
        for i, c in enumerate(self.colors):
            if c not in colors:
                colors[c] = tuple(((c >> k) & 255) / 255. for k in (16, 8, 0)) + (1.,)
            attr.data[i].color_srgb = colors[c]
        data.color_attributes.active_color = attr
        # glTF custom scalar for the instanced gait and palette shaders.
        if self.parts:
            assert len(self.parts) == len(self.v)
            part = data.attributes.new('_PART', 'FLOAT', 'POINT')
            part.data.foreach_set("value", self.parts)
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        return obj

    def loft(self, profiles, color, n=10, smooth=True):
        # Closed horizontal sections, each (height, x radius, y radius, x, y).
        verts = [(x + a*cos(TAU*i/n), y + b*sin(TAU*i/n), z)
                 for z, a, b, x, y in profiles for i in range(n)]
        faces = [(k+i, k+(i+1)%n, k+n+(i+1)%n, k+n+i)
                 for k in range(0, len(verts)-n, n) for i in range(n)]
        faces.extend([tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))])
        self.add(verts, faces, color, smooth)

    def oval(self, p, radii, color, n=9, rings=6, tilt=0):
        x, y, z = p
        a, b, c = radii
        start = len(self.v)
        angles = [(i/(rings-1) - .5) * 3.02 for i in range(rings)]
        self.loft([(z + c*sin(t), a*cos(t), b*cos(t), x, y) for t in angles], color, n)
        if tilt:
            mat = Euler((0, tilt, 0)).to_matrix()
            self.v[start:] = [mat @ (V(pt)-V(p)) + V(p) for pt in self.v[start:]]

    def drape(self, points, radius, color):
        for a, b in zip(points, points[1:]):
            self.log(a,b,radius,radius,color,6)

    def log(self, a, b, r, end, color, n=7, smooth=True):
        a, b = V(a), V(b)
        d = (b-a).normalized()
        u = d.orthogonal().normalized()
        v = d.cross(u)
        ring = [u*cos(i*TAU/n) + v*sin(i*TAU/n) for i in range(n)]
        pts = [a+t*r for t in ring] + [b+t*end for t in ring]
        self.add(pts, [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)] +
                 [tuple(reversed(range(n))), tuple(range(n,2*n))], color, smooth)

    def box(self, p, size, color, rotation=(0,0,0)):
        rot = Euler(rotation).to_matrix()
        a,b,c = (k*.5 for k in size)
        corners = [V(p)+rot @ V((x,y,z)) for z in (-c,c) for y in (-b,b) for x in (-a,a)]
        self.add(corners, [(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)],
                 color, False)


def uniform(m, blue, mounted=False, portrait=False, light=False):
    # Sack coat, collar, straps, haversack, blanket, boots and a forage cap
    # or felt hat. The interactive scene animates these neutral poses.
    coat, pants = (0x263b56, 0x7792ab) if blue else (0x8c8170, 0x756453)
    trim = 0x18263c if blue else 0x61503b
    skin = 0xbb7951
    n = 24 if portrait else 9
    h = .56 if mounted else 0
    for s in [-1,1]:
        j = .096*s
        if mounted:
            m.part = 15
            m.loft([(1.18,.079,.074,.301,.366*s),(1.258,.11,.104,.314,.355*s),
                    (1.33,.143,.101,.231,.308*s),(1.485,.178,.126,.095,.204*s),
                    (1.595,.171,.152,-.008,.114*s)],pants,n)
            m.loft([(.846,.063,.064,.168,.391*s),(.97,.066,.062,.217,.388*s),
                    (1.125,.095,.08,.271,.372*s),(1.19,.095,.084,.297,.36*s),
                    (1.208,.104,.089,.305,.36*s)],BOOT,n)
            m.oval((.244,s*.384,.868),(.151,.061,.061),BOOT,n,5)
        else:
            m.part = 2
            m.loft([(.08,.076,.074,-.019,j),(.13,.094,.091,-.024,j),
                    (.161,.086,.087,-.012,j),(.176,.098,.089,-.011,j),
                    (.21,.074,.08,-.018,j),(.229,.088,.086,-.011,j),
                    (.275,.079,.075,-.008,j),(.344,.091,.083,-.012,j),
                    (.434,.078,.081,.024,j),(.461,.087,.082,.027,j),
                    (.492,.084,.082,.034,j),(.534,.095,.09,.028,j),
                    (.676,.104,.094,.013,j),(.888,.121,.104,0,j*.95)], pants, n)
            m.loft([(.014,.143,.062,.044,j),(.052,.146,.061,.043,j),
                    (.077,.128,.06,.039,j),(.109,.087,.058,-.012,j),
                    (.154,.066,.059,-.024,j)],BOOT,n)
            m.oval((.047,j,.024),(.154,.067,.024),INK,n,4)
        m.part = 1
        e = (-.019+.023*s,.248*s,1.139+h)
        w = (.289,.17*s,1.094+h) if mounted else (.098,.254*s,.922)
        if mounted:
            m.log(e,w,.079,.057,coat,n)
            m.log(V(w).lerp(V(e),.15),w,.062,.062,trim,n)
        else:
            start = .919
        profile = [(1.078,.079,.072,e[0]+.042,.256),(1.115,.086,.079,e[0]+.009,.249),
                   (1.146,.073,.076,e[0],.247),(1.17,.089,.085,e[0]-.009,.247),
                   (1.193,.079,.077,e[0]+.002,.242),(1.217,.092,.082,e[0]-.003,.245),
                   (1.337,.094,.084,.024,.232),(1.414,.081,.077,.037,.215),
                   (1.455,.067,.062,.033,.197),(1.473,.038,.033,.041,.181)]
        if not mounted:
            profile[:0] = [(start,.062,.054,w[0],.254),(.958,.059,.058,.075,.254),
                           (.986,.07,.065,.068,.252),(1.018,.077,.067,.049,.253)]
            m.log(w,(.079,.254*s,.964),.064,.063,trim,n)
        m.loft([(z+h,a,b,x,y*s) for z,a,b,x,y in profile],coat,n)
        palm = V(w)+(V(w)-V(e)).normalized()*.058
        m.oval(palm,(.042,.034,.066),skin,n,5,1.51 if mounted else -.47)
        m.oval(palm+V((.023,-s*.023,.013)),(.02,.021,.038),skin,6,4,.43)
    m.part = 3
    m.loft([(z+h,a,b,x,0) for z,a,b,x in [
        (.695,.165,.255,-.024),(.76,.16,.244,-.025),(.96,.151,.211,-.008),
        (1.026,.135,.19,.005),(1.103,.143,.195,.016),(1.248,.157,.216,.026),
        (1.393,.15,.245,.033),(1.456,.118,.223,.047),(1.503,.094,.097,.051)]],coat,n+3)
    # Uneven wool hem and pleats at the small of the back.
    for i in range(len(m.v) - (n+3)*9,len(m.v)):
        x,y,z=m.v[i]
        fold = cos(47*y+2.7*z)*max(0,1-abs(z-h-.82)*4.4)
        m.v[i] = (x-.021*fold,y+.007*fold,z+.009*fold)
    m.log((.052,0,1.471+h),(.06,0,1.6+h),.078,.077,skin,n)
    m.log((.054,0,1.466+h),(.054,0,1.531+h),.102,.092,trim,n)
    for i in range(5):
        m.oval((.154+min(i,3)*.009,0,1.065+h+i*.084),(.009,.013,.013),BRASS,6,4)
    m.loft([(1.004+h,.153,.209,.005,0),(1.064+h,.152,.21,.011,0)],INK,n+4)
    m.oval((.165,0,1.032+h),(.009,.048,.032),BRASS,8,4)
    for s in [-1,1]:
        # Follow the curvature of the coat to the shoulder instead of
        # bridging across it with a rigid length of leather.
        for face in [-1,1]:
            pts = []
            for i,(x,r,z,y) in enumerate([
                    (0,.087,1.011,-.184),(.019,.132,1.149,-.09),
                    (.025,.166,1.26,0),(.036,.143,1.384,.088),
                    (.043,.104,1.452,.131),(.043,.057,1.474,.149),
                    (.043,.005,1.482,.153)]):
                for edge in [-1,1]:
                    pts.append((x+face*r,(y+.019*edge)*s,h+z-edge*.011*(i<5)))
            faces=[(i,i+1,i+3,i+2) for i in range(0,12,2)]
            if s*face < 0:
                faces=[f[::-1] for f in faces]
            m.add(pts,faces,0xb29975 if s==-1 else BOOT)
        m.log((-.135,s*.152,.799+h),(-.134,s*.16,1.035+h),.004,.006,trim,5)
        m.log((-.125,s*.08,1.083+h),(-.092,s*.153,1.42+h),.004,.004,trim,5)
    m.part = 9
    m.box((-.124,.194,.89+h),(.126,.192,.202),STRAP,(0,-.21,-.32))
    m.box((-.19,.222,.932+h),(.023,.2,.117),BOOT,(0,-.21,-.32))
    m.log((-.134,-.15,.899+h),(-.138,-.229,.907+h),.101,.104,0x83765f,15)
    m.log((-.138,-.228,.91+h),(-.138,-.24,.91+h),.093,.087,0x938a76,15)
    m.log((-.136,-.19,.982+h),(-.136,-.19,1.027+h),.018,.016,0x8b826f,9)
    m.log((-.136,-.19,1.027+h),(-.136,-.19,1.041+h),.012,.013,SUNWOOD,8)
    m.drape([(-.225,-.208,.884+h),(-.218,-.195,.975+h),(-.138,-.187,1.081+h),
             (-.087,-.178,1.158+h)],.009,0xb49972)
    for i in range(3):
        m.log((-.137,-.241-.002*i,.909+h),(-.137,-.242-.002*i,.909+h),
              .063-.023*i,.06-.023*i,[0x867963,0x776e61,0x887966][i],12)
    if not mounted and not light:
        m.part = 7
        m.loft([(1.058,.058,.12,-.19,0),(1.087,.085,.168,-.183,0),
                (1.198,.095,.183,-.174,0),(1.371,.093,.178,-.16,0),
                (1.424,.068,.14,-.163,0)],0x584534,12)
        m.loft([(1.213,.046,.108,-.226,0),(1.246,.059,.169,-.219,0),
                (1.363,.053,.171,-.204,0),(1.411,.038,.142,-.191,0)],0x403329,12)
        for s in [-1,1]:
            m.box((-.267,.117*s,1.25),(.019,.025,.293),STRAP,(0,.07,0))
            m.box((-.282,.117*s,1.188),(.011,.039,.031),BRASS)
            m.drape([(-.151,.146*s,1.364),(-.088,.138*s,1.451),
                     (.023,.126*s,1.495),(.147,.13*s,1.409),
                     (.178,.102*s,1.295),(.105,.151*s,1.121)],.016,STRAP)
        m.part = 8
        m.log((-.168,-.232,1.475),(-.168,.232,1.475),.085,.081,0x958771,n+3)
        for s in [-1,1]:
            m.log((-.168,.115*s,1.475),(-.168,.149*s,1.475),.087,.087,BOOT,n+3)
            for y in [.178,.192,.197]:
                m.log((-.168,y*s,1.475),(-.168,(y+.006)*s,1.475),.085,.085,0x665045,n+3)
            m.log((-.255,.13*s,1.462),(-.255,.13*s,1.483),.017,.016,0x91794c,6)
            for r,c in [(.067,SHALE),(.058,0xae9673),(.047,0x746049),(.039,0xa4967e),(.024,BARK)]:
                m.log((-.168,.23*s,1.475),(-.168,(.24-.1*r)*s,1.475),r,r,c,n)
    if portrait:
        if not light:
            for s in [-1,1]:
                for r in [.024,.037,.052,.07,.079]:
                    pts=[(-.168+r*cos(t*.314),.239*s,1.475+r*sin(t*.314)) for t in range(21)]
                    m.drape(pts,.0021,0x685441)
                for k in range(4):
                    m.log((-.278,.116*s,1.216+.018*k),(-.279,.116*s,1.22+.018*k),.002,.002,INK)
                for band in [.176,.184,.207]:
                    m.log((-.168,band*s,1.475),(-.168,(band+.003)*s,1.475),.085,.084,BARK,28)
        for s in [-1,1]:
            for k in range(6):
                p = V((.038,.222*s,1.412+h)).lerp(V((.01+s*.04,.271*s,1.136+h)),.55+.078*k)
                m.oval(p,(.089-rand(0,.008),.087,.024),coat,18,6,rand(-.4,.4))
            for k in range(6):
                m.oval((-.02,.122*s,.763+.04*k),(.147,.122,.042),coat,19,6,rand(-.33,.33))
            m.drape([(-.14,.196*s,.94),(-.168,.175*s,1.08),(-.165,.178*s,1.353),
                     (-.076,.18*s,1.473),(.04,.173*s,1.484)],.0095,0x755338)
        for i in range(110):
            t = 1.022+i*(TAU-2.044)/110
            m.drape([(.025+.105*cos(t),.099*sin(t),1.692),
                     (.026+.106*cos(t+.03),.097*sin(t+.03),1.635+rand(-.012,.012)),
                     (.035+.089*cos(t+.061),.076*sin(t+.061),1.568+rand(-.023,.027))],
                    rand(.0025,.0069),choice([INK,STRAP,0x3a2d21,0x39271d]))
    m.part = 4
    m.loft([(z+h,a,b,x,0) for z,a,b,x in [
        (1.539,.044,.046,.115),(1.563,.075,.067,.091),(1.604,.093,.078,.076),
        (1.648,.101,.087,.068),(1.693,.099,.084,.066),(1.732,.094,.079,.061),
        (1.775,.078,.069,.047)]],skin,n+2)
    m.oval((.021,0,1.675+h),(.096,.096,.126),0x422e25,n+2,7)
    m.loft([(1.619+h,.019,.017,.171,0),(1.636+h,.024,.022,.17,0),
            (1.688+h,.013,.011,.158,0)],skin,7)
    for s in [-1,1]:
        m.oval((.053,.085*s,1.641+h),(.021,.015,.033),skin,7,4)
        m.oval((.151,.041*s,1.67+h),(.007,.016,.006),INK,6,4)
        m.log((.166,.015*s,1.681+h),(.136,.062*s,1.683+h),.005,.009,STRAP,5)
        m.log((.176,0,1.609+h),(.151,.044*s,1.593+h),.013,.009,STRAP,6)
    m.loft([(1.575+h,.051,.056,-.002,0),(1.617+h,.067,.077,-.008,0),
            (1.654+h,.077,.087,.014,0),(1.697+h,.08,.084,.02,0)],0x392821,12)
    for i in range(17):
        a=1.493+i*.206
        x,y=.021+.088*cos(a),.084*sin(a)
        m.log((x,y,1.679+h),(x-.005,y*.88,1.58+h+sin(i*1.58)*.014),.013,.006,0x403024,5)
    m.part = 17
    m.loft([(1.494+h,.035,.031,.119,0),(1.543+h,.071,.068,.112,0),
            (1.578+h,.069,.078,.103,0),(1.604+h,.058,.07,.099,0)],0x4b3223,n)
    for s in [-1,1]:
        m.log((.089,.07*s,1.637+h),(.135,.055*s,1.548+h),.012,.032,STRAP)
    m.part = 5
    if blue:
        m.oval((.165,0,1.710+h),(.105,.099,.015),INK,n+4,5,.16)
        m.loft([(1.688+h,.115,.107,.058,0),(1.73+h,.118,.111,.057,0),
                (1.77+h,.12,.113,.044,0),(1.793+h,.109,.104,.059,0),
                (1.808+h,.101,.1,.081,0)],coat,n+6)
        m.log((.058,0,1.695+h),(.058,0,1.722+h),.115,.115,trim,n+5)
    else:
        m.part = 6
        start = len(m.v)
        m.oval((.058,0,1.711+h),(.207,.179,.011),0x594834,n+9,5,.052)
        m.v[start:] = [(x,y,z+1.18*y*y-.012*sin(y*17+x*12)) for x,y,z in m.v[start:]]
        m.part = 5
        m.loft([(1.712+h,.129,.119,.058,0),(1.814+h,.105,.095,.058,0),
                (1.826+h,.09,.079,.058,0)],BARK,n+4)
        m.log((.058,0,1.717+h),(.058,0,1.748+h),.127,.123,INK,n+4)


def horse(m):
    # One connected topline, full haunches, deep chest and narrowing flank.
    hide, dark, mane = 0x985735, 0x4b3027, 0x291e1c
    m.part = 10
    start = len(m.v)
    m.loft([(x, ry, rz, 0, z) for x, ry, rz, z in [
        (-1.002,.096,.145,1.29),(-.95,.248,.253,1.281),(-.793,.345,.341,1.246),
        (-.614,.377,.367,1.238),(-.382,.34,.344,1.218),(-.13,.335,.364,1.166),
        (.156,.362,.413,1.152),(.396,.343,.428,1.174),(.612,.303,.393,1.217),
        (.805,.263,.296,1.206),(.914,.143,.181,1.214)]],hide,14)
    m.v[start:] = [(x,y,z) for y,z,x in m.v[start:]]
    m.part = 11
    m.loft([(1.202,.303,.28,.568,0),(1.42,.311,.251,.64,0),
            (1.562,.302,.211,.657,0),(1.708,.267,.169,.726,0),
            (1.904,.202,.142,.828,0),(2.03,.157,.111,.914,0),
            (2.101,.103,.089,1.,0)],hide,12)
    m.loft([(1.581,.068,.074,1.404,0),(1.64,.122,.103,1.38,0),
            (1.766,.104,.087,1.293,0),(1.863,.176,.105,1.181,0),
            (1.963,.179,.137,1.12,0),(2.058,.146,.126,1.078,0),
            (2.116,.079,.082,.998,0)],hide,11)
    m.oval((1.404,0,1.63),(.126,.107,.096),dark,9,6,-.52)
    m.loft([(1.482,.101,.129,.398,0),(1.659,.086,.101,.481,0),
            (1.873,.091,.107,.64,0),(2.029,.085,.098,.814,0),
            (2.123,.071,.063,.977,0)],mane,8)
    for i in range(11):
        x,z=.47+.043*i,1.62+.045*i
        m.log((x,-.043,z+.04), (x-.048,-.162,z-.135+.028*cos(i)),.054,.008,mane,5)
    for i in range(5):
        y = (i-2)*.016
        m.log((1.002,y,2.112),(1.271,y-.024,2.001+.008*i),.027,.004,mane,6)
    m.part = 14
    for i in range(6):
        y = (i-3)*.017
        m.log((-1.13,y,.731),(-1.26-.025*cos(i),y,.222+.052*sin(i)),.039,.009,mane,5)
    m.loft([(.244,.073,.053,-1.234,.029),(.487,.102,.067,-1.231,.013),
            (.698,.085,.069,-1.141,0),(.995,.061,.083,-1.085,0),
            (1.347,.055,.085,-1.031,0),(1.498,.069,.053,-.938,0)],mane,8)
    for s in [-1,1]:
        m.part = 11
        m.loft([(2.041,.051,.041,.991,.072*s),(2.161,.048,.032,.993,.093*s),
                (2.245,.006,.007,1.022,.113*s)],dark,6)
        m.oval((1.202,.127*s,1.974),(.039,.023,.026),dark,8,5,-.41)
        m.oval((1.207,.148*s,1.975),(.024,.012,.016),0x170f0b,7,4,-.41)
        m.oval((1.217,.159*s,1.978),(.005,.004,.005),0xd8bb97,5,3)
        m.log((1.15,.134*s,2.016),(1.243,.119*s,1.994),.019,.009,hide,7)
        m.oval((1.474,.088*s,1.649),(.032,.017,.023),INK,6,4,-.32)
        m.oval((1.108,.097*s,1.912),(.118,.061,.139),hide,10,7,-.385)
        m.drape([(1.005,.107*s,2.094),(1.077,.166*s,1.933),
                 (1.346,.113*s,1.648)],.014,BOOT)
        m.log((1.261,.127*s,1.663),(1.427,.083*s,1.762),.015,.014,BOOT,6)
        m.log((1.426,.083*s,1.762),(1.456,0,1.779),.014,.013,BOOT,6)
        m.log((1.064,.12*s,2.047),(1.209,.028*s,2.034),.014,.011,BOOT,6)
        m.log((1.209,.028*s,2.034),(1.219,0,2.033),.011,.012,BOOT,6)
        m.oval((1.08,.17*s,1.949),(.019,.011,.026),BRASS,6,4,.2)
        m.oval((1.323,.116*s,1.661),(.023,.011,.023),BRASS,6,4)
        m.part = 16
        m.drape([(1.329,.117*s,1.66),(.965,.203*s,1.574),(.63,.239*s,1.552),
                 (.334,.169*s,1.658)],.012,BOOT)
        # Shoulder, carpus and fetlock vs. stifle, hock and pastern.
        for fore in [True, False]:
            m.part = 12 if fore else 13
            foot = (.601 if fore else -.731) + s*(.071 if fore else -.101)
            joint = .654 if fore else -.824
            thigh = [(1.248,.209,.129,.629),(1.081,.173,.138,.634),
                     (.911,.117,.094,.578),(.798,.088,.074,.613)] if fore else [
                (1.378,.227,.157,-.662),(1.207,.308,.181,-.698),
                (.991,.239,.14,-.631),(.892,.141,.109,-.62),(.734,.099,.073,-.74)]
            m.loft([(z,a,b,x,.193*s) for z,a,b,x in
                    [(.56,.059,.046,joint),(.661,.062,.052,joint)]+sorted(thigh)],hide,8)
            m.loft([(z,a,b,x,.193*s) for z,a,b,x in [
                (.081,.058,.051,foot+.026),(.171,.067,.054,foot-.012),
                (.217,.054,.043,foot-.007),(.298,.042,.036,foot),
                (.51,.049,.039,joint),(.575,.069,.054,joint),
                (.626,.067,.051,joint),(.665,.053,.043,joint)]],dark,7)
            m.loft([(.004,.092,.068,foot+.065,.193*s),(.023,.09,.068,foot+.065,.193*s),
                    (.103,.064,.053,foot+.033,.193*s)],mane,8)
        m.part = 15
        # Layered saddle cloth, saddle skirt, stirrup leather and iron.
        m.loft([(1.08,.354,.044,-.086,.326*s),(1.137,.391,.06,-.083,.321*s),
                (1.413,.392,.074,-.089,.284*s),(1.528,.367,.093,-.085,.144*s)],0x644234,9)
        m.oval((-.078,.283*s,1.376),(.321,.085,.174),BOOT,9,5,.06)
        m.drape([(.188,.373*s,1.383),(.133,.43*s,.814),(.341,.43*s,.814),
                 (.196,.392*s,1.15)],.015,STRAP)
        m.log((.164,.438*s,.804),(.316,.438*s,.804),.018,.016,0x887766)
        m.oval((-.417,.282*s,1.354),(.143,.097,.127),STRAP,8,5,.2)
    m.oval((-.043,0,1.515),(.431,.33,.109),BOOT,11,7)
    m.log((-.399,-.318,1.574),(-.399,.318,1.574),.088,.081,0x837764,10)
    for s in [-1,1]:
        m.log((-.399,.184*s,1.574),(-.399,.221*s,1.574),.091,.091,BOOT,10)


def building(m, barn=False):
    # Gabled outbuilding or a one-storey brick house. Front faces -Y.
    a, b, h = (5, 3.8, 5) if barn else (8,4.6,4.32)
    rise = b*.705
    wall = 0x906d4d if barn else 0x995944
    trim = 0xb39e78 if barn else 0xe3d5b9
    m.box((0,0,.01),(a*2+.17,b*2+.19,1.05),SHALE)
    m.box((0,0,(h+.48)/2),(2*a,2*b,h-.48),wall)
    for side in [-1,1]:
        m.add([(side*a,-b,h),(side*a,b,h),(side*a,0,h+rise)],
              [(0,1,2) if side==1 else (0,2,1)],wall,False)
        m.box((0,(b*.5+.1)*side,h+rise*.5), (2*a+.66,b*1.29,.15),0x48433d,(-side*.616,0,0))
        m.box((0,(b+.31)*side,h-.21),(2*a+.73,.155,.19),trim)
        for k in range(1,10):
            m.box((0,k*.1*b*side,h+rise*(1-k*.1)+.14),(2*a+.56,.078,.053),SHALE)
        if not barn:
            m.box(((a-.69)*side,0,h),(1.02,1.27,2*rise+2.7),wall)
            m.box(((a-.69)*side,0,h+rise+1.2),(1.23,1.51,.3),0x793e31)
            for j in [-2,-1,1,2]:
                x = j*3.12
                y = (b+.08)*side
                m.box((x,y,2.358),(1.35,.171,2.173),trim)
                m.box((x,y+.097*side,2.358),(1.087,.07,1.896),0x36404a)
                for k in [-1,1]:
                    m.box((x+.949*k,y,2.358),(.54,.157,2.15),0x303f36)
                    m.box((x+.183*k,y+.15*side,2.358),(.042,.049,2.05),trim)
                for k in range(-2,3):
                    m.box((x,y+.156*side,2.358+k*.322),(1.205,.05,.045),trim)
        else:
            for k in range(28):
                m.box((-.965*a+k*a/14,(b+.04)*side,(h+.41)*.5),(.055,.065,h-.43),BARK)
        m.box((0,(b+.11)*side,1.92),(1.92,.169,2.86),trim)
        m.box((0,(b+.21)*side,1.807),(1.52,.121,2.64),BOOT)
    for i in range(3):
        m.box((0,-b-.5-i*.36,.21-i*.095),(3.42,.48,.51-i*.135),SHALE)
    if not barn:
        m.box((0,-b-.932,3.533),(4.55,2.29,.164),0x514d45,(.159,0,0))
        for s in [-1,1]:
            m.box((s*1.951,-b-1.771,1.73),(.185,.185,3.35),trim)


def fence(m):
    for x in [-1.92,1.92]:
        m.log((x,0,-.26),(x+.057,0,1.33),.112,.095,BARK,5,False)
    for h in [.27,.643,1.03]:
        m.log((-2.061,.091,h),(2.061,.089,h+.051),.086,.068,SUNWOOD,5,False)


def carter_house(m):
    """East facade and outbuildings. NPS Franklin NHL nomination, §7.
    The road is to local -Y and north is local +X after placement.
    The 54 ft frontage is documented. Smaller dimensions are approximations.
    """
    a = 54 * .3048 / 2
    b, h = 3.45, 4.96
    brick, dark, limestone, eave = 0xa4563e, 0x743a2c, 0x988772, 0xe1d7c0
    glass, wood, shingle = 0x324048, 0x423427, 0x4b4841

    def sash(x,y,z,front,width=1.14,height=1.86):
        s = -1 if front else 1
        m.box((x,y,z),(width+.21,.135,height+.19),eave)
        m.box((x,y+s*.076,z),(width,.064,height),glass)
        for i in [-1,1]:
            m.box((x+i*width/6,y+s*.127,z),(.032,.049,height),eave)
            m.box((x+i*(width/2+.258),y+s*.052,z),(.26,.115,height+.082),eave)
            m.box((x+i*(width/2+.258),y+s*.126,z),(.196,.059,height-.08),glass)
        # Two six-light sashes. Slim sidelights flank the central window.
        for i in [-1,0,1]:
            m.box((x,y+s*.165,z+i*height/4),(width+.94,.045,.054 if i else .076),eave)
        m.box((x,y+s*.075,z-height/2-.12),(width+1.17,.31,.15),limestone)
        m.box((x,y+s*.073,z+height/2+.15),(width+1.1,.29,.151),eave)
        for i in [-1,1]:
            m.box((x+i*(width/2+.509),y+s*.114,z),(.185,.17,height+.211),eave)
            m.box((x+i*(width/2+.507),y+s*.113,z+height/2-.01),(.253,.209,.138),eave)

    m.box((0,0,.278),(2*a+.113,2*b+.137,1.31),limestone)
    m.box((0,0,(h+.9)/2),(2*a,2*b,h-.9),brick)
    for s in [-1,1]:
        # Windows and cellar vents above the limestone courses.
        sash(s*4.72,-b-.04,2.584,True)
        m.box((s*4.75,-b-.08,.532),(1.186,.094,.447),wood)
        for i in range(-4,5):
            m.box((s*4.75+.118*i,-b-.146,.535),(.03,.053,.452),limestone)
        # Parapet courses, central end chimneys and stone cap.
        for k in range(6):
            width = (b+.09)*(6-k)/3
            m.box((s*(a-.08),0,h+.228+k*.454),(.375,width,.462),brick)
            m.box((s*(a-.08),0,h+.444+k*.454),(.469,width+.095,.062),limestone)
        m.box((s*(a+.16),0,4.32),(.507,1.361,8.795),brick)
        m.box((s*(a+.16),0,8.584),(.682,1.53,.29),dark)
        m.box((s*(a+.16),0,8.787),(.69,1.546,.133),limestone)
        # The west windows on the end walls belong to the 20th-century
        # alterations. Only the eastern opening on the south wall remains.
        if s<0:
            x,y = s*(a+.046),-1.82
            m.box((x,y,2.65),(.119,1.14,2.036),eave)
            m.box((x+s*.078,y,2.65),(.055,1.037,1.885),glass)
            for i in [-1,1]:
                m.box((x+s*.114,y+.171*i,2.65),(.047,.041,1.941),eave)
            for i in [-1,0,1]:
                m.box((x+s*.119,y,2.65+.471*i),(.045,1.067,.045),eave)
        m.add([(s*a,-b,h),(s*a,b,h),(s*a,0,h+2.56)],
              [(0,1,2) if s>0 else (0,2,1)],brick,False)
        m.box((0,s*b*.52,h+1.125),(2*a-.39,4.46,.17),shingle,(-s*.611,0,0))
        # Overlapping cedar courses. Taper and seam variation are shaded
        # in local coordinates so a roof needs only one web draw call.
        for i in range(21):
            d = (i+.5)*.174
            m.box((0,s*d,h+2.487-.7*d),(2*a-.38,.224,.048),
                  [0x625748,0x675c4f,0x635949,0x6b5e4f,0x5e5449][(i*7)%5],(-s*.521,0,0))
        m.box((0,s*.074,h+2.495),(2*a-.24,.184,.066),0x756758,(-s*.55,0,0))
    # Door surround, pilaster capitals, eight recessed panels and sidelights.
    m.box((0,-b-.068,2.123),(2.695,.164,2.487),eave)
    for s in [-1,1]:
        m.box((.38*s,-b-.157,2.067),(.743,.12,2.265),wood)
        for i in range(4):
            m.box((.38*s,-b-.237,1.246+.545*i),(.611,.055,.449),0x6e5139)
            m.box((.38*s,-b-.275,1.246+.545*i),(.528,.046,.366),STRAP)
        m.box((s*1.024,-b-.169,2.174),(.296,.126,1.922),glass)
        for i in range(5):
            m.box((s*1.024,-b-.251,1.473+i*.358),(.303,.038,.046),eave)
        for x in [.831,1.263]:
            m.box((s*x,-b-.247,2.114),(.135,.152,2.395),eave)
            for z in [1.039,3.11]:
                m.box((s*x,-b-.248,z),(.209,.217,.158),eave)
    m.box((0,-b-.235,3.26),(2.952,.38,.164),eave)
    hub = V((0,-b-.216,3.32))
    for k in range(24):
        u = V((cos(k*pi/24),0,sin(k*pi/24)))
        v = V((cos((k+1)*pi/24),0,sin((k+1)*pi/24)))
        m.add([hub,hub+u*1.23,hub+v*1.23],[(0,1,2)],glass,False)
        m.log(hub+u*1.24,hub+v*1.24,.071,.071,eave,6)
        m.log(hub+u*.226,hub+v*.226,.028,.028,eave,5)
        if k%3 == 0:
            m.log(hub+u*.225,hub+u*1.239,.018,.018,eave,5)
    for i in range(6):
        hstep = .955-i*.156
        m.box((0,-b-.419-i*.355,hstep*.5-.025),(3.128,.432,hstep),limestone)
    # Rear frame ell with a shaded gallery on its south side.
    m.box((5.283,b+3.968,2.15),(5.653,8.014,4.16),0xbaa88c)
    for i in range(26):
        m.box((2.443,b+4,1.081+i*.121),(.08,7.943,.035),eave)
    for s in [-1,1]:
        m.box((5.283+s*1.45,b+3.91,4.971),(3.59,8.345,.158),shingle,(0,s*.516,0))
    m.box((-2.718,b+1.116,.752),(10.998,2.642,.435),limestone)
    m.box((-2.718,b+1.116,4.188),(11.094,2.694,.146),shingle,(-.177,0,0))
    for k in range(6):
        m.box((-7.935+2.045*k,b+2.219,2.379),(.134,.148,3.129),eave)
    for x in [-6.6,-2.3,1.5]:
        m.box((x,b+.045,2.1),(1.24,.102,2.358),eave)
        m.box((x,b+.122,2.1),(1.059,.09,2.109),wood)

    # Detached kitchen west of the house. Smokehouse and frame office south.
    for x,y,w,d,tint in [(3.6,20.12,7.1,5.26,brick),(-19.2,6.2,4.4,4.51,brick),
                         (-19.5,-2.04,5.72,4.38,0xc7bfa7)]:
        m.box((x,y,.1),(w+.14,d+.14,.695),limestone)
        m.box((x,y,1.77),(w,d,2.985),tint)
        for s in [-1,1]:
            m.box((x,y+s*d*.25,3.79),(w+.72,d*.685,.14),shingle,(-s*.514,0,0))
            m.add([(x+s*w/2,y-d/2,3.261),(x+s*w/2,y+d/2,3.261),(x+s*w/2,y,4.369)],
                  [(0,1,2) if s==1 else (0,2,1)],tint,False)
        m.box((x,y-d*.5-.022,1.379),(1.247,.1,2.124),eave)
        m.box((x,y-d*.5-.09,1.379),(1.067,.111,1.973),wood)
        if y<0:
            for k in range(20):
                m.box((x,y-d*.5-.018,.52+k*.137),(w,.032,.025),SHALE)
            for s in [-1,1]:
                m.box((x+s*1.707,y-d*.5-.044,1.823),(.89,.082,1.376),eave)
                m.box((x+s*1.707,y-d*.5-.091,1.823),(.715,.082,1.216),glass)
        if y>10:
            m.box((x-w*.5,y,2.502),(.62,1.096,5.31),brick)


    # Cornice, water table, and the chipped nosing of the stone steps.
    for side in (-1,1):
        for z,depth,tall,c in [(h-.262,.115,.071,0xb9a88b),(h-.181,.179,.077,eave),
                               (h-.052,.29,.064,0xbaa786),(h+.01,.34,.076,eave),
                               (.958,.085,.066,0xc2ad8e)]:
            m.box((0,(b+depth*.5)*side,z),(2*a-.16,depth+.02,tall),c)
    for i in range(6):
        z = .93-i*.156
        m.box((0,-b-.596-i*.355,z-.039),(3.177,.17,.085),0xb6a38a)
    # Door furniture and a narrow shadow along the centre joint.
    for side in (-1,1):
        m.box((side*.077,-b-.307,1.98),(.061,.023,.244),0x76522d)
        m.oval((side*.077,-b-.366,2.021),(.041,.057,.041),BRASS,7,4)
    m.box((0,-b-.248,2.069),(.028,.074,2.206),INK)
    # Four divided courses of rough stone around the well at the west
    # end of the ell. The visible coping is an interpretation.
    for layer in range(4):
        for k in range(12):
            angle = (k+layer*.5)*TAU/12
            x,y = 5.96+.51*cos(angle),13.21+.51*sin(angle)
            m.box((x,y,.073+.166*layer),(.251,.276,.162),
                  [0x8e806e,0x9d9079,0x786c5c,0xb1a08c][(k+layer)%4],(0,0,angle))
    m.log((5.96,13.21,0),(5.96,13.21,.23),.46,.46,0x191813,12)
    # Elevate the well's small roof on two posts.
    for side in (-1,1):
        m.box((5.96+side*.709,13.21,1.094),(.107,.142,2.328),BARK)
        m.box((5.96,13.21+.435*side,2.35),(2.16,1.04,.108),shingle,(-.53*side,0,0))


def orchard_tree(m):
    """A crooked trunk, a few last leaves and bare twigs for close views."""
    r = Random(478)
    u = r.uniform
    palette = [0x6f361e,0xa6632d,0xbd8937,0x78452a,0xc19752,0x935928]
    bark = [0x49382b,0x524235,0x635040,0x433831]

    def fork(p, d, width, depth):
        n = d.length
        t = u(0,TAU)
        q = p+d*.55+V((cos(t),sin(t),u(-.45,.45)))*n*.118
        end = p+d
        tint = r.choice(bark)
        for a,b,w in ((p,q,1),(q,end,.8)):
            if width>.034:
                m.log(a,b,width*w,width*w*.83,tint,6 if depth>2 else 4)
            else:
                for normal in [V((1,0,.17)),V((0,1,0))]:
                    v=(b-a).cross(normal).normalized()*max(.009,width*w)
                    m.add([a-v,a+v,b+v*.69,b-v*.69],[(0,1,2,3)],tint,False)
        if depth:
            for j in range(2):
                turn = t + j*2.68
                delta = d.normalized()*.86 + V((cos(turn),sin(turn),u(-.32,.53)))*u(.4,1.04)
                fork(end,delta.normalized()*n*u(.54,.79),width*(.56 if j else .718),depth-1)
            if depth>2:
                fork(q,V((-cos(t),-sin(t),u(.24,.76)))*n*.68,width*.45,depth-2)
        elif r.random()<.58:
            color = r.choice(palette)
            for _ in range(r.randint(4,11)):
                pos = end+V((u(-.32,.32),u(-.29,.29),u(-.31,.29)))
                v = V((u(-.12,.12),u(-.14,.14),u(-.12,.12)))
                w = V((u(-.067,.067),u(-.068,.068),u(-.068,.068)))
                m.add([pos-v,pos+w,pos+v,pos-w],[(0,1,2,3)],color,False)

    m.loft([(-.32,.71,.61,-.04,0),(.15,.51,.49,0,.03),(.77,.38,.384,.12,.074),
            (1.75,.31,.341,.067,.028),(2.36,.299,.314,-.09,.072),
            (3.24,.263,.254,.027,.069),(4.44,.171,.184,.22,.02),(5.59,.113,.12,.325,.164)],
           0x514237,11)
    for j in range(7):
        a=j*TAU/7
        m.log((.09,.072,.682),(cos(a)*u(1,1.6),sin(a)*u(1,1.36),-.133),
              .24,.064,r.choice(bark),6)
    for j in range(10):
        a=2.399*j
        h=2.18+j*.36
        p=V((-.045+.041*j,.065,h))
        d=V((cos(a),sin(a),u(.21,.62)+.069*j)).normalized()
        fork(p,d*u(2.15,3.06),.147-.006*j,4 if j%3 else 5)


def yard_wall(m):
    """A reusable length of dry stone wall with variable beds and capstones."""
    r = Random(322)
    for row,count in enumerate([6,7,6,9]):
        edges = [-1.8]+[3.6*(i+r.uniform(-.28,.28))/count-1.8 for i in range(1,count)]+[1.8]
        for a,b in zip(edges,edges[1:]):
            c = r.choice([0x82766a,0x96846b,0x9c8976,0x786d61,0x665846])
            m.box(((a+b)/2,r.uniform(-.029,.029),[-.025,.233,.414,.583][row]),
                  (b-a-.013,.498-.048*row,[.322,.182,.168,.154][row]),c,
                  (r.uniform(-.055,.055),r.uniform(-.038,.038),r.uniform(-.035,.035)))


def field_meshes():
    for name in ['Federal','Volunteer','FederalRider','VolunteerRider','House','Barn','Fence','Carter','Orchard','StoneWall']:
        m = Model()
        if name == 'Carter':
            carter_house(m)
        elif name in ['House','Barn']:
            building(m, name=='Barn')
        elif name=='Orchard':
            orchard_tree(m)
        elif name=='StoneWall':
            yard_wall(m)
        elif name=='Fence':
            fence(m)
        else:
            if 'Rider' in name:
                horse(m)
            uniform(m, name.startswith('Federal'), 'Rider' in name)
        yield m.finish(name)


def models():
    list(field_meshes())
    bpy.ops.export_scene.gltf(filepath=str(OUT/'franklin.glb'), export_format='GLB',
                              export_materials='NONE', export_vertex_color='ACTIVE',
                              export_attributes=True, export_all_vertex_colors=True, export_texcoords=False,
                              export_animations=False, export_yup=True)


if 'models' in ARGS:
    models()

# The same tree generator supplies high resolution silhouettes for the web
# and full three-dimensional stands of timber for the title plate.
def tree(seed, full=True, foliage=0.45):
    r = Random(seed).uniform
    m = Model()
    def limb(start, vec, radius, level):
        mid = start + vec*.5 + V((r(-.15,.15), r(-.15,.15), r(-.09,.13)))*vec.length
        end = start + vec
        tint = choice([0x44362c,0x493c33,0x625247,0x584435])
        n = 7 if level>2 else 4
        m.log(start, mid, radius, .8*radius, tint, n)
        m.log(mid, end, .8*radius, .56*radius, tint, n)
        if level:
            for side in [-1,1]:
                t = r(0,TAU)
                d = vec.normalized()*.74 + V((cos(t)*side,sin(t)*side,r(-.31,.57)))*r(.52,1.1)
                limb(end,d.normalized()*vec.length*r(.62,.87),radius*.635,level-1)
            if level>1:
                t = r(0,TAU)
                limb(mid,V((cos(t),sin(t),r(.25,1.32))).normalized()*vec.length*r(.45,.78),
                     radius*.46,level-1)
        elif r(0,1) < foliage:
            color = choice([0x825136,0xa06833,0x735039,0x86472c,0xc18943,0x9d5532,0x6d6132])
            for _ in range(25 if full else 11):
                p = end + V((r(-.44,.44),r(-.42,.42),r(-.33,.34)))
                u = V((r(-.1,.1),r(-.12,.12),r(-.06,.06)))
                v = V((r(-.08,.08),r(-.1,.1),r(-.1,.1)))
                m.add([p+u,p+u*.1+v*.49,p-u,p-v*.48], [(0,1,2,3)], color, False)
    start = V((0,0,-.3))
    for i in range(5):
        end = start + V((r(-.26,.26),r(-.19,.19),r(1.19,1.69)))
        m.log(start,end,.39-.054*i,.335-.054*i,BARK,10)
        for side in [-1,1]:
            t = i*2.399+side*1.53
            limb(end,V((cos(t),sin(t),r(.51,1.39))).normalized()*r(2.15,3.28),
                 .165-i*.016,5 if full else 3)
        start = end
    return m


def setup_render(width, height, samples, name):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 1
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = .028
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.quality = 92
    scene.render.filepath = str(OUT / (name+'.webp'))
    scene.world = bpy.data.worlds.new('Evening')
    scene.world.use_nodes = True
    camera = bpy.data.cameras.new('Field camera')
    scene.camera = bpy.data.objects.new('Lens',camera)
    scene.collection.objects.link(scene.camera)
    camera.clip_end = 4000
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    return camera


def aim(eye, at):
    scene.camera.location = eye
    scene.camera.rotation_euler = (V(at)-V(eye)).to_track_quat('-Z','Y').to_euler()


def sun(direction, strength, color):
    light = bpy.data.lights.new('Late light', 'SUN')
    light.energy, light.color, light.angle = strength, color, .018
    obj = bpy.data.objects.new('Sun', light)
    scene.collection.objects.link(obj)
    obj.rotation_euler = (-V(direction)).to_track_quat('-Z','Y').to_euler()


class Nodes:
    def __init__(self, owner):
        self.tree = owner.node_tree
        self.tree.nodes.clear()

    def add(self, kind, inputs=None, **attrs):
        n = self.tree.nodes.new('ShaderNode'+kind)
        for key,value in attrs.items():
            setattr(n,key,value)
        for key, value in (inputs or {}).items():
            if isinstance(value,bpy.types.NodeSocket):
                self.tree.links.new(value,n.inputs[key])
            else:
                n.inputs[key].default_value = value
        return n.outputs

    def math(self, op, a, b=0):
        return self.add('Math',{0:a,1:b},operation=op)[0]

    def mix(self, a, b, f, mode='MIX'):
        return self.add('MixRGB',{0:f,1:a,2:b},blend_type=mode)[0]


def pigment(fog=True, sky_ray=None):
    mat = bpy.data.materials.new('Pigmented wool, timber and soil')
    mat.use_nodes = True
    g = Nodes(mat)
    color = g.add('VertexColor',layer_name='Pigment')['Color']
    position = g.add('NewGeometry')['Position']
    if fog:
        noise = g.add('TexNoise',{'Vector':position,'Scale':21.,'Detail':4.,'Roughness':.75})[0]
        color = g.mix(color, g.math('MULTIPLY',noise,2.),.79,'MULTIPLY')
        grain = g.add('TexNoise',{'Vector':position,'Scale':176.,'Detail':2.})[0]
        stain = g.add('TexNoise',{'Vector':position,'Scale':5.,'Detail':6.})[0]
        color = g.mix(color,g.math('MULTIPLY',stain,2.1),.71,'MULTIPLY')
        bump = g.add('Bump',{'Height':grain,'Strength':.47,'Distance':.004})[0]
        surface = g.add('BsdfPrincipled',{'Base Color':color,'Roughness':.84,'Normal':bump})[0]
        d = g.add('CameraData')['View Distance']
        visibility = g.math('EXPONENT',g.math('MULTIPLY',d,-.0041))
        haze = g.add('Emission',{'Color':(1.,.648,.384,1.),'Strength':.96})[0]
        view = g.add('NewGeometry')['Incoming']
        ray = g.add('VectorMath',{0:view,1:sky_ray if sky_ray is not None else V((-.146,-1,-.103)).normalized()},
                    operation='DISTANCE')['Value']
        glow = g.math('EXPONENT',g.math('MULTIPLY',ray,-18.))
        warm = g.add('Emission',{'Color':(1.,.538,.192,1.),'Strength':g.math('MULTIPLY',glow,1.49)})[0]
        surface = g.add('MixShader',{0:visibility,1:haze,2:surface})[0]
        surface = g.add('AddShader',{0:surface,1:warm})[0]
    else:
        surface = g.add('BsdfDiffuse',{'Color':color})[0]
    g.add('OutputMaterial',{'Surface':surface})
    return mat


def woodland():
    camera = setup_render(640,640,8,'timber')
    camera.type = 'ORTHO'
    camera.ortho_scale = 16.4
    aim((0,-28,7.83),(0,0,7.83))
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = 'RGBA'
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 1.
    sun((-.5,-1,.6),4.7,(1,.99,.945))
    mat = pigment(False)
    for i,density in enumerate([.17,.61,.95]):
        obj = tree(271+i*14,True,density).finish('Timber')
        obj.data.materials.append(mat)
        scene.render.filepath = str(OUT / ('tree-'+str(i)+'.webp'))
        bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(obj,do_unlink=True)


def stubble():
    """Bake an original clump of split blades and dry, heavy seed heads."""
    camera = setup_render(768,384,8,'stubble')
    camera.type = 'ORTHO'
    camera.ortho_scale = 1.32
    aim((0,-2,.31),(0,0,.31))
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = 'RGBA'
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 1.19
    sun((-.63,-1,.49),4.4,(1,.97,.85))
    m = Model()
    for clump in range(33):
        x,y = rand(-.44,.44), rand(-.13,.14)
        h = rand(.098,.391)*(1-.75*abs(x))
        for i in range(17):
            a,b = x+rand(-.039,.039),y+rand(-.027,.027)
            length = h*rand(.39,1.3)
            width = rand(.002,.009)
            lean = rand(-.189,.185)
            blade = choice([0xb2864e,0xdac686,0xb0a273,0x8f8145,0x6e7047,0x96733d,0xe2c98f,0xa19c63])
            pts=[]
            for layer in range(6):
                t=layer*.2
                dx=lean*t*t
                r=width*(1.03-t)
                z=length*t-abs(dx)*.346-.033
                pts.extend([(a+dx-r,b,z),(a+dx+r,b+.003,z)])
            m.add(pts,[(j,j+1,j+3,j+2) for j in range(0,10,2)],blade)
        if clump%3:
            p=V((x,y,-.03))
            d=V((rand(-.125,.154),.03,rand(.324,.55)))
            m.log(p,p+d,.0026,.0014,0xd3b371,4)
            for j in range(8):
                tip=p+d*(.91+j*.014)
                m.log(tip,tip+V(((-1)**j*.008,.001,.027)),.004,.001,0xe9cd91,4)
    obj=m.finish('Standing stubble')
    obj.data.materials.append(pigment(False))
    bpy.ops.render.render(write_still=True)


if 'stubble' in ARGS:
    stubble()


def evening_sky(direction):
    g = Nodes(scene.world)
    ray = g.add('TexCoord')['Generated']
    height = g.add('SeparateXYZ',{0:ray})['Z']
    # Angular distance drives a warm corona and a small, very bright disk.
    sep = g.add('VectorMath',{0:ray,1:direction},operation='DISTANCE')['Value']
    upper = g.math('MULTIPLY',height,3.42)
    blue = g.mix((1.85,1.04,.528,1),(.073,.131,.254,1),upper)
    stretched = g.add('VectorMath',{0:ray,1:(3.,4.,13.)},operation='MULTIPLY')[0]
    cloud = g.add('TexNoise',{'Vector':stretched,'Scale':1.32,'Detail':7.,'Roughness':.636,
                              'Distortion':.41})[0]
    wisps = g.math('MULTIPLY',g.math('SUBTRACT',cloud,.39),4.34)
    sky = g.mix(blue,(.115,.122,.184,1),wisps)
    rim = g.math('MULTIPLY',g.math('SUBTRACT',cloud,.405),8.)
    sky = g.mix(sky,g.mix((1.87,1.09,.61,1),sky,rim),.42)
    for radius,strength in [(4.,1.1),(14.,4.3),(63.,8.),(220.,18.)]:
        value = g.math('MULTIPLY',strength,g.math('EXPONENT',g.math('MULTIPLY',sep,-radius)))
        sky = g.mix(
            sky,g.mix((0,0,0,1), (strength,strength*.533,strength*.175,1),
                      g.math('DIVIDE',value,strength)),1,'ADD')
    sky = g.mix(sky,(108.,89.,48.,1),g.math('LESS_THAN',sep,.013))
    back = g.add('Background',{'Color':sky})[0]
    ambient = g.add('Background',{'Color':(.266,.358,.56,1),'Strength':.82})[0]
    g.add('OutputWorld',{'Surface':g.add('MixShader',{0:g.add('LightPath')['Is Camera Ray'],
                                                     1:ambient,2:back})[0]})


def model_studio():
    """Keep a separate scene with every mesh exported to the site."""
    studio = bpy.data.scenes.new('Carter House and field models')
    studio.render.engine = 'CYCLES'
    studio.cycles.samples = 32
    studio.world = bpy.data.worlds.new('Daylight')
    studio.world.color = (.46,.54,.67)
    neutral = pigment(False)
    slots = {'Carter':(0,0), 'House':(-32,5), 'Barn':(-32,19),
             'Federal':(-2,-11), 'Volunteer':(-4,-11),
             'FederalRider':(3,-10), 'VolunteerRider':(6,-10), 'Fence':(10,-6),
             'Orchard':(11,-4),'StoneWall':(-10,-7)}
    def move_to_studio(obj):
        studio.collection.objects.link(obj)
        scene.collection.objects.unlink(obj)
    for obj in field_meshes():
        move_to_studio(obj)
        x,y = slots[obj.name]
        obj.location=(x,y,0)
        if obj.name not in ['Carter','House','Barn','Fence','Orchard','StoneWall']:
            obj.rotation_euler.z = -2.21
        obj.data.materials.append(neutral)
    plane=Model()
    plane.box((0,0,-.15),(100,100,.26),0x907a4f)
    floor=plane.finish('Presentation ground')
    floor.data.materials.append(neutral)
    move_to_studio(floor)
    key=bpy.data.lights.new('Studio sun','SUN')
    key.energy, key.color, key.angle=4., (1.,.79,.595), .03
    lamp=bpy.data.objects.new('Daylight',key)
    studio.collection.objects.link(lamp)
    lamp.rotation_euler = V((.52,.81,-.61)).to_track_quat('-Z','Y').to_euler()
    lens=bpy.data.cameras.new('East front')
    lens.lens=40
    studio.camera=bpy.data.objects.new('Carter House camera',lens)
    studio.collection.objects.link(studio.camera)
    studio.camera.location=(-12.3,-25.,5.4)
    studio.camera.rotation_euler = (V((0,0,3.64))-studio.camera.location).to_track_quat('-Z','Y').to_euler()
    if bpy.context.screen:
        for area in bpy.context.screen.areas:
            if area.type == 'VIEW_3D':
                space = area.spaces.active
                space.region_3d.view_perspective = 'CAMERA'
                space.shading.color_type = 'VERTEX'
                space.overlay.show_overlays = False


def field_study():
    """Editable rest poses with named selection groups for each shader joint."""
    camera = setup_render(1920,1080,24,'field-study')
    scene.name = 'Franklin - the ranks'
    camera.lens = 51
    aim((3,-9.2,2.02),(.11,0,1.112))
    sun((-1,-.74,.51),4.9,(1,.78,.54))
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 1.05
    scene.render.filepath = '//Franklin-study.webp'
    tint = pigment(False)
    slots = {'Volunteer':(-.52,-.85,-.91), 'Federal':(.46,-.86,-2.09),
             'VolunteerRider':(-2.61,.9,-.97), 'FederalRider':(2.44,.9,-2.41)}
    parts = ['Sleeves and hands','Trousers and shoes','Coat and straps','Head','Hat',
             'Brim','Knapsack','Roll','Bags','Barrel and back','Neck and head',
             'Forelegs','Hind legs','Tail','Seat and tack','Reins','Beard']
    for name, (x,y,angle) in slots.items():
        m = Model()
        if 'Rider' in name:
            horse(m)
        uniform(m, name.startswith('Federal'), 'Rider' in name)
        obj = m.finish(name+' study')
        obj.location = (x,y,0)
        obj.rotation_euler.z = angle
        obj.data.materials.append(tint)
        for i, label in enumerate(parts,1):
            indexes = [k for k,p in enumerate(m.parts) if i==p]
            if indexes:
                obj.vertex_groups.new(name=label).add(indexes,1.,'REPLACE')
    ground = Model()
    ground.box((0,0,-.07),(120,120,.134),0x96876b)
    ground.finish('Sward').data.materials.append(tint)
    model_studio()
    bpy.ops.wm.save_as_mainfile(filepath=str(Path.cwd()/'Franklin-Ranks.blend'),compress=True)


if 'studio' in ARGS:
    field_study()


def cover():
    camera = setup_render(960 if DRAFT else 2400, 540 if DRAFT else 1350, 4 if DRAFT else 28,
                          'draft' if DRAFT else 'franklin')
    camera.lens = 35
    aim((0,0,1.445),(0,10,1.235))
    camera.dof.use_dof = True
    camera.dof.focus_distance = 3.38
    camera.dof.aperture_fstop = 2.6
    direction = V((.146,1,.103)).normalized()
    evening_sky(direction)
    sun(direction,11.,(1,.539,.199))
    mat = pigment()
    def place(proto,x,y,z=0,angle=0,scale=1):
        obj = bpy.data.objects.new(proto.name,proto.data)
        scene.collection.objects.link(obj)
        obj.location = (x,y,z)
        obj.rotation_euler[2] = angle
        obj.scale = (scale,scale,scale)
        return obj
    def template(m,name):
        obj = m.finish(name)
        if name in ['Infantry','Guard','Rider']:
            bevel = obj.modifiers.new('Worn seams','BEVEL')
            bevel.width, bevel.segments, bevel.angle_limit = .009, 3, .68
            bevel.use_clamp_overlap = False
            graph = bpy.context.evaluated_depsgraph_get()
            obj.data = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
            obj.modifiers.clear()
        if name == 'Oak' and len(obj.data.polygons)>20000:
            # Round joints in the foreground without subdividing the tree line.
            bevel = obj.modifiers.new('Rounded bark','BEVEL')
            bevel.width, bevel.segments, bevel.angle_limit = .025, 3, .58
            bevel.use_clamp_overlap = False
            bevel.limit_method = 'ANGLE'
            graph = bpy.context.evaluated_depsgraph_get()
            obj.data = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
            obj.modifiers.clear()
        obj.data.materials.append(mat)
        obj.hide_render = True
        return obj
    def ground(x,y):
        return (.059*sin(.62*x+y*.44)+.037*cos(.91*x-y*.54)-.054*y)*exp(-.026*abs(y)) + \
            .92*sin(x*.07+y*.035)*min(1.,abs(y)/49) + .17*cos(x*.18-y*.13)-.16
    def lane(y):
        return -.145*y+4.1*sin(y*.062)-1.038
    m = Model()
    for i in range(146):
        y0 = .36*i+.0085*i*i
        y1 = .36*(i+1)+.0085*(i+1)**2
        for j in range(-64,64):
            pts=[]
            for k,y in [(j,y0),(j+1,y0),(j+1,y1),(j,y1)]:
                x = k*(.19+y*.009)
                pts.append((x,y,ground(x,y)))
            stripe = abs(pts[0][0]-lane(y0))
            c = choice([0x69523c,0x685540,0x68533b]) if stripe < 1.5 else 0x655133
            m.add(pts,[(0,1,2,3)],c)
    place(template(m,'Hillside'),0,0)
    # Hundreds of thousands of tapered, bent blades grouped in seeded tussocks.
    grasses = []
    for _ in range(8):
        m = Model()
        size = rand(.7,1.25)
        for _ in range(65):
            x,y = rand(-.125,.125),rand(-.15,.15)
            h = rand(.14,.49)*size
            dx,dy = rand(-.13,.17),rand(-.14,.14)
            w = rand(.002,.009)
            c = choice([0xaa8343,0x887340,0x715f30,0x847041,0xc59a59,0xb8964f,0x706838,0x977445])
            m.add([(x-w,y,-.04),(x+w,y,-.04),(x+dx*.25+w*.58,y+dy*.27,h*.6),
                   (x+dx*.25-w*.58,y+dy*.27,h*.6),(x+dx,y+dy,h)],
                  [(0,1,2,3),(3,2,4)],c,False)
            if rand(0,1)<.076:
                m.log((x+dx,y+dy,h),(x+dx*1.21,y+dy*1.23,h+.055),w*.76,.0004,0xe1be79,3)
        grasses.append(template(m,'Oat grass'))
    for _ in range(5800):
        y = rand(1.35,5.42)**2
        x = rand(-.56,.56)*y
        s = min(1.99,rand(.64,1.41)*(.78+y*.054))
        d = abs(lane(y)-x)
        if .35<d<1.36:
            s *= .13
        elif d<.35:
            s *= .51
        place(choice(grasses),x,y,ground(x,y),rand(-1.2,1.2),s)

    trees = [template(tree(237+k*11,k<3,rand(.07,.74)),'Oak') for k in range(8)]
    for x,y,k,s in [(-5.6,10,0,.97),(6.8,12,1,.91),(-2.29,7.2,2,.93),(-12,41,1,.9),
                    (11,32,2,.61),(-16,31,3,1.09),(28,54,0,.91),(8,100,1,.72)]:
        place(trees[k],x,y,ground(x,y),rand(0,6),s)
    for _ in range(310):
        y = choice([rand(105,165),rand(180,237),rand(72,111)])
        x = rand(-.68,.68)*y
        if abs(x/y-.12)<.153 and y<130:
            continue
        place(choice(trees[3:]),x,y,ground(x,y),rand(0,TAU),rand(.21,.8))
    for i in range(3):
        m=Model()
        last=None
        for j in range(-720,721):
            x = j*.47
            y = 213+100*i
            z = (8+7*i + sin(.031*x+1.73*i)*5.6 + 3.38*cos(.062*x+.55*i) +
                 1.42*sin(.131*x)+rand(-.42,.58))
            high = (x,y,z)
            low = (x,y,-7)
            if last:
                m.add([last[0],low,high,last[1]],[(0,1,2,3)],0x333834,False)
            last = low,high
        place(template(m,'Distant ridge'),0,0)
    house = Model()
    building(house)
    place(template(house,'Farmstead'),16.1,87,ground(16.1,87),-.37,.79)
    barn = Model()
    building(barn,True)
    place(template(barn,'Outbuilding'),-4,90,ground(-4,90),.17,.79)
    m = Model()
    fence(m)
    rails = template(m,'Chestnut rail')
    for i in range(14):
        x,y = 2.04+i*.412,6.38+3.8*i
        place(rails,x,y,ground(x,y),1.46,1.0)
    for i in range(18):
        x,y = -1.22-i*.309,6.44+3.82*i
        place(rails,x,y,ground(x,y),1.651,1.)
    foot = Model()
    uniform(foot,True,portrait=True)
    blue = template(foot,'Infantry')
    guard = Model()
    uniform(guard,True,portrait=True,light=True)
    light = template(guard,'Guard')
    cavalry = Model()
    horse(cavalry)
    uniform(cavalry,True,True)
    rider = template(cavalry,'Rider')
    for x,y,a,s in [(.935,3.05,2.239,1.094),(-.973,5.46,1.76,.967),
                    (.011,7.31,1.82,1),(-.561,10.83,1.34,1.09),(-1.492,11.464,1.69,1.01)]:
        place(blue if y < 5 or y>8 else light,x,y,ground(x,y),a,s)
    for j in range(3):
        for i in range(14):
            y = 14+1.66*i+rand(-.3,.3)
            x = lane(y)+(j-1)*.84+rand(-.18,.18)
            place(choice([light,blue]),x,y,ground(x,y),1.72+rand(-.37,.31),rand(.88,1.11))
    place(rider,1.527,10.628,ground(1.527,10.628),2.389,1.024)
    for i in range(2):
        x,y = 4.3+i*.98,29+4*i
        place(rider,x,y,ground(x,y),1.94+rand(-.2,.2),1.04)
    for i in range(125):
        x,y = rand(-30,30),rand(45,50)
        place(blue,x,y,ground(x,y),1.54+rand(-.3,.3),rand(.91,1.08))
    if '--save' in ARGS or '--save-only' in ARGS:
        # Keep the original, editable site meshes in a separate studio scene.
        # No external textures or linked libraries are needed when it reopens.
        scene.name = 'Road to Franklin'
        scene.render.filepath = '//franklin.webp'
        model_studio()
        # Hide the prototype duplicates parked at the origin of the road scene.
        for obj in scene.objects:
            if obj.hide_render:
                obj.hide_viewport = True
        bpy.ops.wm.save_as_mainfile(filepath=str(Path.cwd() / 'Franklin.blend'),compress=True)
        scene.render.filepath = str(OUT / 'franklin.webp')
    if '--save-only' not in ARGS:
        bpy.ops.render.render(write_still=True)


def carter_plate():
    """An original Cycles view for the house entrance and the WebGL fallback."""
    lens = setup_render(880 if DRAFT else 2100,495 if DRAFT else 1182,
                        4 if DRAFT else 20,'yard-proof' if DRAFT else 'carter')
    scene.name = 'Carter House from the pike'
    lens.lens = 30.5
    aim((-7.65,-24.6,2.05),(-.44,-2.58,3.72))
    lens.dof.use_dof = True
    lens.dof.focus_distance, lens.dof.aperture_fstop = 21, 4
    direction = V((-.477,.928,.113)).normalized()
    evening_sky(direction)
    sun(direction,8.4,(1,.53,.212))
    mat = pigment(sky_ray=-direction)
    # Diffuse skylight returned by the open ground to the east.
    fill = bpy.data.lights.new('Open sky','AREA')
    fill.energy, fill.shape, fill.size, fill.color = 1980, 'DISK', 19, (.86,.886,1.)
    bounce = bpy.data.objects.new('Sky reflection',fill)
    scene.collection.objects.link(bounce)
    bounce.location = (7.1,-11,11.5)
    bounce.rotation_euler = (-bounce.location).to_track_quat('-Z','Y').to_euler()

    def finish(model,name):
        obj = model.finish(name)
        obj.data.materials.append(mat)
        return obj

    def copy(proto,x,y,z,angle,scale):
        obj = bpy.data.objects.new(proto.name,proto.data)
        scene.collection.objects.link(obj)
        obj.location, obj.rotation_euler[2] = (x,y,z),angle
        obj.scale = (scale,scale,scale)
        return obj

    # Use the same building as the interactive field. For the still,
    # resolve individual brick faces, bedding joints and cedar shakes.
    model = Model()
    carter_house(model)
    finish(model,'Carter east front')
    # The tall upper panes catch sky, while the bottom lights reflect
    # the darker tree line. Keep the irregularities of individual panes.
    panes = Model()
    for side in [-1,1]:
        for row in range(4):
            for col in [-2,-1,0,1,2]:
                center = 4.72*side
                offset = .38*col if abs(col)<2 else .414*col
                w = .345 if abs(col)<2 else .161
                depth = -3.612 if abs(col)<2 else -3.654
                shade = [0x292829,0x393839,0x565658,0x80878c][row]
                panes.box((center+offset,depth,1.8865+row*.465),(w,.01,.412),
                          shade+choice([-1,0,1])*0x060504)
    finish(panes,'Sky in the panes')
    brick = Model()
    for row in range(52):
        z = .94+.077*row
        for k in range(76):
            x = -8.09 + k*.215 + (row%2)*.107
            if x > 8.12:
                continue
            c = choice([0x8e483a,0x884432,0xa9523b,0x974b38,0x8a4836,0x794032,0xb05c45])
            brick.box((x,-3.451+rand(-.003,.002),z),(.204,.024,rand(.06,.069)),c,
                      (0,rand(-.014,.014),0))
    for row in range(4):
        for k in range(26):
            x = -8.12 + k*.64 + .28*(row%2)
            if abs(x)<7.99 and (abs(abs(x)-4.75)>.88 or row in [0,3]):
                brick.box((x,-3.52,.087+row*.23),(.623,rand(.04,.069),.217),
                          choice([0xa79b84,0x928674,0x958974,0xb5a58a]))
    for i in range(21):
        d = (i+.5)*.174
        x = -8.03
        while x<7.99:
            w = min(8.02-x,rand(.094,.206))
            brick.box((x+w*.5,-d,7.49-.7*d+rand(-.005,.005)),(max(.001,w-.006),.226,.038),
                      choice([0x64584b,0x6f6255,0x645b55,0x504b46,0x584e45]),(.52,0,0))
            x+=w
    face = finish(brick,'Cedar, brick and stone')
    bevel = face.modifiers.new('Worn edges','BEVEL')
    bevel.width, bevel.segments = .003, 1
    soil = Model()
    soil.box((0,5,-.2),(540,240,.39),0x725637)
    finish(soil,'Earth')
    # The straight stone-paved walk in the photographs is postwar.
    bed = Model()
    for j in range(154):
        y = -5.31-j*.131
        a = 1.16+.074*sin(y*.847)
        bed.add([(-a,y,.004),(-a-.09,y-.145,.004),(a+.097,y-.145,.004),(a,y,.004)],
                [(0,1,2,3)],0x967253,False)
    for _ in range(1460):
        x,y=rand(-1.23,1.23),rand(-24,-5.9)
        r = rand(.01,.045)
        bed.oval((x,y,.012),(r,r*.81,r*.4),choice([0x604835,0x9f8669,0x80644b]),5,3)
    finish(bed,'Footpath')
    grasses=[]
    for _ in range(6):
        bunch=Model()
        for _ in range(84):
            x,y = rand(-.31,.31),rand(-.29,.29)
            h = rand(.04,.245)
            u,v = rand(-.087,.085),rand(-.077,.079)
            w = rand(.002,.009)
            c=choice([0x95703b,0x725d31,0xb4914b,0x9e8243,0x98804c,0x777235])
            bunch.add([(x-w,y,-.02),(x+w,y,-.02),(x+u*.27+w*.55,y+v*.28,h*.67),
                       (x+u*.27-w*.55,y+v*.28,h*.67),(x+u,y+v,h)],[(0,1,2,3),(3,2,4)],c,False)
        obj = finish(bunch,'Dry grass')
        obj.hide_render = obj.hide_viewport = True
        grasses.append(obj)
    for _ in range(5500):
        x,y=rand(-17,17),rand(-24,3)
        if abs(x)<rand(1.05,1.64) or (abs(x)<8.28 and y> -3.62):
            continue
        copy(choice(grasses),x,y,0,rand(0,TAU),rand(.31,1.7))
    # Blend tufts of different heights into the ragged margins of the track.
    for _ in range(450):
        x,y=choice([-1,1])*rand(.94,1.54),rand(-23,-6.28)
        copy(choice(grasses),x,y,0,rand(0,TAU),rand(.26,.85))
    litter=Model()
    for _ in range(3900):
        x,y = rand(-14,14),rand(-23,-4)
        if abs(x)<1.3 and rand(0,1)<.83:
            continue
        c = choice([0xc08642,0x7d402a,0x8e4e26,0xad6226,0xae8b54])
        a = rand(0,TAU)
        u,v = .109*cos(a),.109*sin(a)
        litter.add([(x-u,y-v,.022),(x+v*.48,y-u*.48,.002),(x+u,y+v,.058),(x-v*.5,y+u*.5,.012)],
                   [(0,1,2),(2,3,0)],c,False)
    finish(litter,'Fallen leaves')
    for j,(x,y,s) in enumerate([(-11.32,-9.55,1.38),(10.75,-7.1,1.13),(-11,9,1.35),(14,6,1.11)]):
        oak = finish(tree(173+j*31,True,.22+.08*j),'Yard tree')
        oak.location=(x,y,0)
        oak.rotation_euler[2] = j*1.24
        oak.scale = (s,s,s)
    for j in range(3):
        row = finish(tree(161+j*12,False,.71),'Distant orchard')
        row.hide_render = row.hide_viewport = True
        for k in range(54):
            x=rand(-85,85)
            y=rand(22,74) if abs(x)<33 else rand(-17,77)
            copy(row,x,y,0,rand(0,TAU),rand(.55,1.66))
    if '--save' in ARGS or '--save-only' in ARGS:
        model_studio()
        scene.render.filepath = '//carter.webp'
        bpy.ops.wm.save_as_mainfile(filepath=str(Path.cwd()/'Carter-House.blend'),compress=True)
        scene.render.filepath = str(OUT/'carter.webp')
    if '--save-only' not in ARGS:
        bpy.ops.render.render(write_still=True)


if 'yard' in ARGS:
    carter_plate()
if 'trees' in ARGS:
    woodland()
if 'cover' in ARGS:
    cover()
