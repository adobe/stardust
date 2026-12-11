# Copyright 2026 Adobe. All rights reserved.
# This file is licensed to you under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License. You may obtain a copy
# of the License at http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software distributed under
# the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
# OF ANY KIND, either express or implied. See the License for the specific language
# governing permissions and limitations under the License.
"""Refine in Figma (README.md, "Fonts"): a page's web fonts, made installable for Figma.

Figma's importer asks for a font by its CSS family and a standard style name ("gotham:Medium"). Web font files are WOFF/WOFF2
and often have their names stripped, so they are converted to TTF/OTF and renamed: family = the CSS family, style = the
standard name for the weight (and Italic). Reads JSON on stdin: {"faces": [{"family", "weight", "style", "url"}], "out": zip path}.
Prints JSON: {"fonts": [file names], "skipped": [reasons]}.
"""
import gzip, io, json, sys, urllib.request, zipfile
from fontTools.ttLib import TTFont

NAMES = {100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black'}


def style_of(weight, italic):
    w = min(NAMES, key=lambda k: abs(k - weight))
    name = NAMES[w]
    return (('Italic' if name == 'Regular' else f'{name} Italic') if italic else name), w


def rename(font, family, style, weight, italic):
    ps = f"{family}-{style.replace(' ', '')}".replace(' ', '')
    names = font['name']
    names.names = [r for r in names.names if r.nameID not in (1, 2, 3, 4, 6, 16, 17)]
    for nid, val in [(1, family), (2, 'Italic' if italic else 'Regular'), (3, f'stardust:{ps}'), (4, f'{family} {style}'), (6, ps), (16, family), (17, style)]:
        names.setName(val, nid, 3, 1, 0x409)
        names.setName(val, nid, 1, 0, 0)
    os2 = font['OS/2']
    os2.usWeightClass = weight
    bold = weight >= 700
    os2.fsSelection = (os2.fsSelection & ~0b1100001) | (0b1 if italic else 0) | (0b100000 if bold else 0) | (0b1000000 if style == 'Regular' else 0)
    font['head'].macStyle = (font['head'].macStyle & ~0b11) | (0b10 if italic else 0) | (0b1 if bold else 0)  # the same flags, as macOS reads them
    if 'CFF ' in font:
        cff = font['CFF '].cff
        cff.fontNames = [ps]
        top = cff.topDictIndex[0]
        top.FamilyName, top.FullName = family, f'{family} {style}'
    return ps


def main():
    req = json.load(sys.stdin)
    done, skipped = [], []
    with zipfile.ZipFile(req['out'], 'w', zipfile.ZIP_DEFLATED) as z:
        for face in req.get('faces', [])[:24]:
            try:
                family = str(face['family']).strip().strip('"\'')
                weight = int(str(face.get('weight') or '400').split()[0]) if str(face.get('weight') or '400').split()[0].isdigit() else 400
                italic = str(face.get('style') or '').lower() in ('italic', 'oblique')
                res = urllib.request.urlopen(urllib.request.Request(face['url'], headers={'user-agent': 'Mozilla/5.0 stardust', 'accept-encoding': 'gzip, br'}), timeout=20)
                data = res.read()
                enc = (res.headers.get('content-encoding') or '').lower()
                if enc == 'gzip' or data[:2] == b'\x1f\x8b':  # served compressed (EDS does): urllib doesn't undo it
                    data = gzip.decompress(data)
                elif enc == 'br':
                    import brotli
                    data = brotli.decompress(data)
                font = TTFont(io.BytesIO(data))
                font.flavor = None
                style, w = style_of(weight, italic)
                ps = rename(font, family, style, w, italic)
                name = f"{ps}.{'otf' if 'CFF ' in font else 'ttf'}"
                buf = io.BytesIO()
                font.save(buf)
                z.writestr(name, buf.getvalue())
                done.append(name)
            except Exception as e:  # one face that can't be read doesn't stop the others
                skipped.append(f"{face.get('family')} {face.get('weight')}: {str(e)[:120]}")
    print(json.dumps({'fonts': done, 'skipped': skipped}))


if __name__ == '__main__':
    main()
