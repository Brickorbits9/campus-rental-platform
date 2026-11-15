from pathlib import Path
import subprocess

rootPath = Path(__file__).resolve().parents[1]
outputPath = rootPath / 'miniprogram/assets/products'
outputPath.mkdir(parents=True, exist_ok=True)
artworks = dict()
artworks['camera'] = ('#E0E8DC', '''
<g transform="translate(120 245) rotate(-7 280 190)">
<rect x="0" y="40" width="560" height="325" rx="50" fill="#212C29"/>
<path d="M0 120 Q0 40 70 40 H490 Q560 40 560 120 V150 H0Z" fill="#B9C4BC"/>
<rect x="80" y="0" width="160" height="65" rx="16" fill="#C8D1CA"/>
<rect x="400" y="73" width="85" height="42" rx="9" fill="#162320"/>
<circle cx="280" cy="210" r="147" fill="#111B19"/>
<circle cx="280" cy="210" r="125" fill="#4D5B55"/>
<circle cx="280" cy="210" r="101" fill="#0C2528"/>
<circle cx="280" cy="210" r="74" fill="#163D43"/>
<circle cx="260" cy="188" r="38" fill="#367176"/>
<ellipse cx="242" cy="165" rx="26" ry="13" fill="#A5D6CF" opacity=".6"/>
<circle cx="60" cy="98" r="13" fill="#DC8E58"/>
<rect x="20" y="163" width="40" height="145" rx="15" fill="#314039"/>
<path d="M550 100 Q655 230 550 375" fill="none" stroke="#536B5A" stroke-width="20"/>
</g>''')
artworks['pocket'] = ('#E9DFCF', '''
<g transform="translate(270 130) rotate(13 130 320)">
<rect x="38" y="200" width="185" height="430" rx="52" fill="#293530"/>
<rect x="62" y="245" width="137" height="180" rx="24" fill="#071B1C"/>
<path d="M74 374L130 305L188 348V412H74Z" fill="#84AA9C"/>
<circle cx="164" cy="280" r="16" fill="#D9C792"/>
<rect x="93" y="145" width="72" height="85" rx="20" fill="#4F5D55"/>
<rect x="0" y="0" width="260" height="180" rx="44" fill="#34453D"/>
<circle cx="131" cy="91" r="68" fill="#111D1B"/>
<circle cx="131" cy="91" r="44" fill="#28525A"/>
<circle cx="116" cy="77" r="17" fill="#83BDB3"/>
<circle cx="106" cy="478" r="21" fill="#EDAE77"/>
<circle cx="170" cy="478" r="21" fill="#0C2019"/>
<path d="M92 560H172" stroke="#6C7C70" stroke-width="8" stroke-linecap="round"/>
</g>''')
artworks['tablet'] = ('#DDD9EC', '''
<g transform="translate(145 130) rotate(-8 250 300)">
<rect x="0" y="0" width="500" height="625" rx="45" fill="#353744"/>
<rect x="20" y="25" width="460" height="575" rx="29" fill="#F5EEE4"/>
<path d="M20 425L165 180L325 390L480 240V575Q480 600 450 600H45Q20 600 20 575Z" fill="#879D9B"/>
<path d="M20 495L208 343L343 491L480 417V575Q480 600 450 600H45Q20 600 20 575Z" fill="#3F6B61"/>
<circle cx="359" cy="138" r="54" fill="#E7B16C"/>
<circle cx="250" cy="13" r="4" fill="#111621"/>
<rect x="530" y="50" width="19" height="540" rx="9" fill="#F8F7F2"/>
<path d="M530 590H549L539 618Z" fill="#A9ACA7"/>
</g>''')
artworks['projector'] = ('#D8E5E7', '''
<g transform="translate(100 230) rotate(-8 300 220)">
<rect x="55" y="40" width="510" height="375" rx="88" fill="#E9EDE8"/>
<path d="M55 190H565V327Q565 415 477 415H143Q55 415 55 327Z" fill="#CBD4CC"/>
<rect x="310" y="85" width="202" height="220" rx="47" fill="#233A34"/>
<circle cx="411" cy="193" r="76" fill="#101F20"/>
<circle cx="411" cy="193" r="51" fill="#315C64"/>
<circle cx="393" cy="174" r="22" fill="#8DBCB2"/>
<g stroke="#7B8E80" stroke-width="10" stroke-linecap="round">
<path d="M108 130H245M108 167H245M108 204H245M108 241H245M108 278H245"/>
</g>
<rect x="200" y="15" width="150" height="30" rx="14" fill="#A4B6A6"/>
<path d="M190 415L170 475M430 415L450 475" stroke="#8FA293" stroke-width="22" stroke-linecap="round"/>
</g>''')
artworks['camping'] = ('#E4E5D4', '''
<g transform="translate(45 180)">
<path d="M50 440L345 20L660 440Z" fill="#D29954"/>
<path d="M345 20L425 440H660Z" fill="#A9703B"/>
<path d="M345 20L50 440H173L345 85Z" fill="#F0C889"/>
<path d="M185 440L345 145L420 440Z" fill="#3D5946"/>
<path d="M185 440L345 145L286 440Z" fill="#6F8764"/>
<path d="M345 20L345 0M50 440L15 485M660 440L695 485" stroke="#68765B" stroke-width="8" stroke-linecap="round"/>
<rect x="80" y="492" width="550" height="35" rx="16" fill="#69846C"/>
<path d="M125 498L166 523M200 498L242 523M275 498L317 523M350 498L392 523M425 498L467 523M500 498L542 523" stroke="#83997C" stroke-width="9"/>
</g>''')
artworks['racket'] = ('#E6DCCF', '''
<g transform="translate(210 90) rotate(-20 200 350)">
<ellipse cx="200" cy="210" rx="155" ry="205" fill="#F5F0E4" stroke="#385B49" stroke-width="20"/>
<g stroke="#ABB79C" stroke-width="3">
<path d="M90 70V351M125 35V385M162 15V405M200 5V415M238 15V405M275 35V385M310 70V351M57 125H343M48 165H352M46 205H354M48 245H352M57 285H343M80 325H320"/>
</g>
<path d="M156 405L180 510H220L244 405" fill="none" stroke="#385B49" stroke-width="14"/>
<rect x="177" y="500" width="46" height="210" rx="18" fill="#DC9560"/>
<path d="M178 535H222M178 570H222M178 605H222M178 640H222M178 675H222" stroke="#C27B4C" stroke-width="7"/>
</g>
<g transform="translate(540 590) rotate(15)">
<path d="M0 0L85 0L70 110H15Z" fill="#F8F4E9"/>
<path d="M12 0L30 108M40 0L43 109M70 0L57 109" stroke="#CDC8B7" stroke-width="5"/>
<ellipse cx="43" cy="111" rx="30" ry="18" fill="#D5BDA4"/>
</g>''')
artworks['console'] = ('#D7E4DF', '''
<g transform="translate(75 295) rotate(-9 325 160)">
<rect x="0" y="0" width="650" height="325" rx="64" fill="#33453B"/>
<rect x="105" y="20" width="440" height="285" rx="20" fill="#14251F"/>
<rect x="122" y="37" width="406" height="251" rx="11" fill="#8DAD9C"/>
<path d="M122 218L260 100L352 204L435 144L528 217V277Q528 288 517 288H133Q122 288 122 277Z" fill="#456F5C"/>
<circle cx="448" cy="88" r="29" fill="#E9C87D"/>
<circle cx="53" cy="87" r="27" fill="#1B3026"/>
<circle cx="597" cy="238" r="27" fill="#1B3026"/>
<path d="M54 206V264M25 235H83" stroke="#E6EEE2" stroke-width="15" stroke-linecap="round"/>
<g fill="#DDB075"><circle cx="579" cy="84" r="10"/><circle cx="618" cy="84" r="10"/><circle cx="598" cy="64" r="10"/><circle cx="598" cy="104" r="10"/></g>
</g>''')

def createSvg(background, drawing):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="800" height="900" viewBox="0 0 800 900">
<defs><filter id="shadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="20" stdDeviation="15" flood-color="#233C2F" flood-opacity=".13"/></filter></defs>
<rect width="800" height="900" fill="{background}"/>
<ellipse cx="400" cy="745" rx="270" ry="33" fill="#233C2F" opacity=".07"/>
<g filter="url(#shadow)">{drawing}</g>
</svg>'''

for name, values in artworks.items():
    (outputPath / (name + '.svg')).write_text(createSvg(*values))

nodePath = '/Users/brickchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node'
sharpPath = '/Users/brickchen/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/sharp'
nodeScript = f'''const fs = require('node:fs');
const path = require('node:path');
const sharp = require('{sharpPath}');
const root = process.argv[1];
Promise.all(fs.readdirSync(root).filter(name => name.endsWith('.svg')).map(name => sharp(path.join(root, name)).resize(560, 630).png().toFile(path.join(root, name.replace('.svg', '.png'))))).catch(error =>
{{
    process.stderr.write(error.message);
    process.exitCode = 1;
}});'''
subprocess.run([nodePath, '-e', nodeScript, str(outputPath)], check=True)
print('7件演示设备插画已生成')
