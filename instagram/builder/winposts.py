JERSEY = '''<svg class="jersey" viewBox="0 0 300 340"><defs><linearGradient id="jg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2d33"/><stop offset="1" stop-color="#121418"/></linearGradient></defs>
<path d="M95 10 Q150 52 205 10 L250 24 L246 92 Q236 120 238 160 L240 330 L60 330 L62 160 Q64 120 54 92 L50 24 Z" fill="url(#jg)" stroke="#c4ced4" stroke-width="6"/>
<path d="M95 10 Q150 52 205 10" fill="none" stroke="#c4ced4" stroke-width="10"/>
<text x="150" y="118" text-anchor="middle" font-size="30" font-weight="800" letter-spacing="4" fill="#c4ced4" font-family="Mona">CASTLE</text>
<text x="150" y="250" text-anchor="middle" font-size="140" font-weight="800" fill="#ffffff" font-family="Mona">5</text></svg>'''

CASH = '''<svg class="cash" viewBox="0 0 220 150"><defs><linearGradient id="bill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9f99d"/><stop offset="1" stop-color="#65a30d"/></linearGradient></defs>
<g transform="rotate(-8 110 75)">
<rect x="20" y="70" width="180" height="60" rx="8" fill="#3f6212" stroke="#1a2e05" stroke-width="3"/>
<rect x="20" y="58" width="180" height="60" rx="8" fill="#4d7c0f" stroke="#1a2e05" stroke-width="3"/>
<rect x="20" y="46" width="180" height="60" rx="8" fill="url(#bill)" stroke="#1a2e05" stroke-width="3"/>
<rect x="30" y="54" width="160" height="44" rx="5" fill="none" stroke="#365314" stroke-width="2" opacity=".6"/>
<circle cx="110" cy="76" r="17" fill="none" stroke="#365314" stroke-width="3"/>
<text x="110" y="85" text-anchor="middle" font-size="24" font-weight="800" fill="#365314" font-family="Mona">$</text>
<rect x="92" y="40" width="36" height="96" rx="4" fill="#ffc24a" stroke="#7c4a03" stroke-width="2"/>
<text x="110" y="93" text-anchor="middle" font-size="13" font-weight="800" fill="#7c4a03" font-family="Mona" transform="rotate(-90 110 88)">TAIL JOSH</text>
</g></svg>'''

HONEST = '<div class="honest">Get the next one. 3 days free at tailjosh.com</div>'

def winpost(id, kicker, title, line, stat, img, hl_top, hl_h, story=False):
    proof = f'<div class="proof"><div class="plabel">Posted before tip-off</div><div class="shotwrap"><img src="src/{img}"><div class="hl" style="top:{hl_top}%;height:{hl_h}%"></div></div></div>'
    head = f'<div class="winbanner"><div class="wb-check">&#10003;</div><div class="wb-text">WINNER</div></div><div class="wtop"><div><div class="kick">{kicker}</div><h1 class="big sm">{title}</h1><div class="wline">{line} &middot; <b class="wstat2">{stat}</b></div></div>{JERSEY}{CASH}</div>'
    if story:
        frames.append((id, "story", f'<div class="frame story win" id="{id}"><div class="glow"></div>{MARK}<div class="mid">{head}{proof}{HONEST}</div><div class="sfoot">21+ &middot; Not a guarantee &middot; 1-800-GAMBLER</div></div>'))
    else:
        feed(id, head + proof + HONEST, "win")

for sid, st in (("w-castle", False), ("ws-castle", True)):
    winpost(sid, "Premium play &middot; Dec 2026 &middot; NBA", 'Stephon Castle<br><span class="g">6+ assists</span>',
            "-138 &middot; 1.5 units", "Final: 7 AST", "whop-premium-castle-blur.png", 64.5, 11.5, story=st)
