import subprocess, sys, glob, os

def pages_of(pdf):
    out = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, errors='replace').stdout
    return out.split('\f')

for pdf in sorted(glob.glob('client/.pagination-verify/pagination-check/*.pdf')):
    name = os.path.basename(pdf)[:-4]
    pgs = pages_of(pdf)
    # pdftotext trailing formfeed creates final empty chunk; drop pure-empty tail
    while pgs and pgs[-1].strip() == '':
        pgs.pop()
    print(f"== {name}: {len(pgs)} pages")
    for i, t in enumerate(pgs, 1):
        clean = ' '.join(t.split())
        head = clean[:70]
        tail = clean[-50:] if len(clean) > 70 else ''
        flag = '  <-- NEAR-BLANK' if len(clean) < 60 else ''
        print(f"   p{i}: {len(clean)} chars | {head!r} ... {tail!r}{flag}")
