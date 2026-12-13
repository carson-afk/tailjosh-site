import json, html

FOOT = '<div class="foot"><span>tailjosh.com</span><span>21+ &middot; Picks are opinions, not guarantees &middot; 1-800-GAMBLER</span></div>'
MARK = '<div class="mark"><b>TAIL</b>JOSH</div>'

def slip(img, cls="slip"):
    return f'<img class="{cls}" src="src/{img}">'

frames = []
def feed(id, body, extra=""):
    frames.append((id, "feed", f'<div class="frame feed {extra}" id="{id}"><div class="glow"></div>{MARK}{body}{FOOT}</div>'))
def story(id, body, extra=""):
    frames.append((id, "story", f'<div class="frame story {extra}" id="{id}"><div class="glow"></div>{MARK}{body}<div class="sfoot">21+ &middot; Not a guarantee &middot; 1-800-GAMBLER</div></div>'))

def slippost(id, kicker, big, sub, img, w=640):
    feed(id, f'''<div class="kick">{kicker}</div><h1 class="big">{big}</h1><div class="sub">{sub}</div>
    <div class="slipwrap" style="width:{w}px">{slip(img)}</div><div class="honest">Recent win. I lose some too. The Global Top 0.1% rank says I win more.</div>''', "slipp")

# ---------- feed, in grid order (1 = top-left) ----------
feed("01-badge", '''<div class="kick">Who's Josh</div>
<h1 class="h">Ranked in the<br><span class="g">global top 0.1%</span><br>on Polymarket.</h1>
<div class="badgecard"><img src="src/badge.png"></div>
<p class="p">I lose some. Everybody does. I win more, and this rank against every trader on the platform proves it. Now you get the plays I bet.</p>''')
slippost("02-eagles", "Recent win &middot; Nov 2026 &middot; Eagles vs. Commanders", '$1K <span class="arr">&rarr;</span> <span class="g">$8.61K</span>', "3-leg combo. All three legs cashed.", "eagles-commanders.png", 690)
feed("03-how", '''<div class="kick">How it works</div>
<h1 class="h">One play a day.<br><span class="g">Right to your phone.</span></h1>
<div class="steps">
<div class="st"><b>01</b><div><h3>Start free</h3><p>Grab the weekly free play, or start the 3-day free trial.</p></div></div>
<div class="st"><b>02</b><div><h3>Get the notification</h3><p>Right to your phone every day at 1 PM ET, plus email.</p></div></div>
<div class="st"><b>03</b><div><h3>Tail it</h3><p>Bet it where it's legal for you, or don't. Cancel anytime.</p></div></div>
</div>
<div class="bubble"><div class="from">Tail Josh &middot; 1:00 PM</div>Today's play is in. Game, line, units, and why I'm on it.</div>''')
feed("04-review-jamie", '''<div class="kick">Reviews</div><div class="q">&ldquo;</div>
<p class="quote">I've tried different picks and strategies, but Josh's picks are the only ones I genuinely trust. The formula speaks for itself, and the results have made me a believer.</p>
<div class="who"><span class="av">J</span><div><b>Jamie</b><small>Paid member before launch</small></div></div>''', "rev")
slippost("05-vikings", "Recent win &middot; Dec 2026 &middot; Vikings vs. Patriots", '$500 <span class="arr">&rarr;</span> <span class="g">$3.18K</span>', "5 legs. 5 for 5.", "vikings-patriots.png", 520)
feed("06-plans", '''<div class="kick">Plans</div>
<h1 class="h">3 days free.<br><span class="g">Then pick your lane.</span></h1>
<div class="plans">
<div class="plan"><h3>The Daily</h3><div class="price">$30<small>/mo</small></div><ul><li>1 play every day, 1 PM ET</li><li>Phone notification + email</li><li>Weekly free play</li></ul></div>
<div class="plan hot"><div class="tag">Most plays</div><h3>Premium</h3><div class="price">$49.99<small>/mo</small></div><div class="alt">or $349/yr</div><ul><li>15+ plays a week</li><li>Extra on weekends</li><li>Phone notification + email</li></ul></div>
</div>
<p class="p c">Cancel anytime. Link in bio.</p>''')
slippost("07-corum", "Recent win &middot; Oct 2026 &middot; Bills vs. Rams", '$300 <span class="arr">&rarr;</span> <span class="g">$1,238</span>', "Blake Corum anytime TD at 23%.", "corum-td.png", 630)
feed("08-freeplay", '''<div class="kick">Every week</div>
<h1 class="h xl">A free play.<br><span class="g">Every week.</span></h1>
<p class="p">No card. No trial. Just drop your number or email and see how I bet before you spend a dollar.</p>
<div class="cta">Get it at tailjosh.com</div>
<p class="p c dim">Link in bio</p>''', "center")
slippost("09-nba", "Recent win &middot; Nov 2026 &middot; NBA", '$500 <span class="arr">&rarr;</span> <span class="g">$2.28K</span>', "Pistons ML, Warriors +5.5, Nuggets/Pels under.", "nba-3leg.png", 740)
feed("10-review-deon", '''<div class="kick">Reviews</div><div class="q">&ldquo;</div>
<p class="quote">I made back the cost of my entire annual subscription on my very first day betting with Josh. That alone told me I made the right decision.</p>
<div class="who"><span class="av">D</span><div><b>Deon</b><small>Annual member before launch</small></div></div>''', "rev")
feed("11-straight", '''<div class="kick">Recent wins &middot; Oct &ndash; Nov 2026</div><h1 class="big">Straight-up <span class="g">winners.</span></h1>
<div class="sub">Not everything is a parlay. 49ers ML and Raiders ML.</div>
<div class="duo"><img class="slip" src="src/49ers-ml.png"><img class="slip" src="src/raiders-ml.png"></div><div class="honest">Recent wins. I lose some too. The Global Top 0.1% rank says I win more.</div>''', "slipp")
feed("12-review-colby", '''<div class="kick">Reviews</div><div class="q">&ldquo;</div>
<p class="quote">One of my biggest wins came from a 7-leg parlay. I put down just $20 and walked away with $5,000.</p>
<div class="who"><span class="av">C</span><div><b>Colby</b><small>$20 &rarr; $5,000 on a 7-leg parlay</small></div></div>
<p class="note">Colby's result, not typical. Most long parlays lose, but we limit the risk and have fun with those ones.</p>''', "rev")


feed("13-worldcup", '''<div class="kick">Recent wins &middot; Jul 2026 &middot; World Cup</div><h1 class="big sm">Two singles.<br><span class="g">Both cashed.</span></h1>
<div class="sub">Bellingham to score at +375. Norway to qualify at +200.</div>
<div class="stack"><img class="wslip" src="src/rb-bellingham.png"><img class="wslip" src="src/rb-norway.png"></div><div class="honest">Recent wins. I lose some too. The Global Top 0.1% rank says I win more.</div>''', "slipp")
slippost("14-sgp", "Recent win &middot; Jan 2026 &middot; Seahawks vs. Rams", '$50 <span class="arr">&rarr;</span> <span class="g">$499.70</span>', "4-leg same-game parlay at +899. Most long parlays lose, but we limit the risk and have fun with those ones.", "rb-seahawks-sgp.png", 820)
feed("15-receipts", '''<div class="kick">Receipts</div><h1 class="h">Every pick seller<br>shows wins.<br><span class="g">Few show a rank.</span></h1>
<div class="wall"><img src="src/eagles-commanders.png"><img src="src/vikings-patriots.png"><img src="src/corum-td.png"><img src="src/rb-seahawks-sgp.png"><img src="src/nba-3leg.png"><img src="src/49ers-ml.png"></div>
<p class="p">Wins on Polymarket and Rainbet, and a Global Top 0.1% rank that counts the losses too.</p>''')
story("s6-worldcup", '''<div class="mid"><div class="kick">Recent wins &middot; World Cup</div><h1 class="big">Bellingham <span class="g">+375</span><br>Norway <span class="g">+200</span></h1>
<div class="stack s two"><img class="wslip" src="src/rb-bellingham.png"><img class="wslip" src="src/rb-norway.png"></div><p class="p c">I lose some too. The Top 0.1% rank says I win more.</p></div>''')
story("s7-athletics", '''<div class="mid"><div class="kick">Recent win &middot; Jun 2026 &middot; MLB</div><h1 class="big">$300 &rarr; <span class="g">$701</span></h1>
<div class="sub">Athletics -2.0 at +134.</div><div class="stack s"><img class="wslip" src="src/rb-athletics.png"></div><p class="p c">I lose some too. The Top 0.1% rank says I win more.</p></div>''')


feed("16-colby-slip", '''<div class="kick">Member win &middot; Colby</div><h1 class="big sm">$74.97 <span class="arr">&rarr;</span> <span class="g">$5,396.80</span></h1>
<div class="sub">3-leg parlay: Nuggets ML, Rockets ML, Flames by exactly 1.</div>
<div class="slipwrap" style="width:560px"><img class="slip" src="src/colby-slip.png"></div>
<div class="honest">Colby&rsquo;s result, not typical. Most long parlays lose, but we limit the risk and have fun with those ones.</div>''', "slipp")


feed("17-sale", '''<div class="kick">Christmas sale &middot; ends Dec 31</div>
<h1 class="h xl"><span class="g">50% off</span><br>every plan.</h1>
<div class="plans">
<div class="plan"><h3>The Daily</h3><div class="price">$15<small> 1st month</small></div><div class="then">then $30/mo</div><ul><li>1 play every day</li><li>Phone notification + email</li></ul></div>
<div class="plan hot"><div class="tag">Best deal</div><h3>Premium</h3><div class="price">$25<small> 1st month</small></div><div class="then">then $49.99/mo</div><div class="alt">or $174.50 1st year, then $349/yr</div><ul><li>15+ plays a week</li><li>Phone notification + email</li></ul></div>
</div>
<p class="renew">3-day free trial, then 50% off your first month or year. Renews at the regular price. Cancel anytime. Ends Dec 31. Link in bio.</p>''')
feed("18-sale-why", '''<div class="kick">Christmas sale</div>
<h1 class="h">Half price.<br><span class="g">Same plays I bet.</span></h1>
<div class="steps">
<div class="st"><b>&#10003;</b><div><h3>Global Top 0.1% on Polymarket</h3><p>A rank that counts the losses too.</p></div></div>
<div class="st"><b>&#10003;</b><div><h3>A notification right to your phone</h3><p>Every day at 1 PM ET. Game, line, units. Plus email.</p></div></div>
<div class="st"><b>&#10003;</b><div><h3>3 days free first</h3><p>Then 50% off your first payment. Renews at regular price.</p></div></div>
</div>
<div class="cta">Ends Dec 31 &middot; tailjosh.com</div>''')
story("s8-sale", '''<div class="mid"><div class="kick">Christmas sale</div><h1 class="h xl"><span class="g">50% off</span><br>every plan.</h1>
<p class="p">First payment half off: The Daily $15, Premium $25 first month or $174.50 first year. Then regular price, auto-renews. Cancel anytime.</p><p class="p">Ends Dec 31.</p><div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')
story("s9-sale-countdown", '''<div class="mid"><div class="kick">Half price ends</div><h1 class="h xl">Dec 31.</h1>
<p class="p">50% off your first payment until the new year. Add a Countdown sticker here.</p><div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')


feed("19-sale-tail", '''<div class="kick">Christmas sale &middot; ends Dec 31</div><h1 class="big sm">Tail the next one<br>for <span class="g">$15.</span></h1>
<div class="sub">3-day free trial, then $15 for your first month of The Daily (then $30/mo).</div>
<div class="slipwrap" style="width:600px"><img class="slip" src="src/eagles-commanders.png"></div>
<div class="honest">A recent win. I lose some too. The Global Top 0.1% rank says I win more. Link in bio.</div>''', "slipp")


PICK = '''<div class="pick"><div class="lg">NHL &middot; Dec 2026</div><div class="mu">Detroit Red Wings <span>vs</span> New York Rangers</div>
<div class="row"><div><small>The play</small><b>Red Wings ML</b></div><div class="r"><small>Odds</small><b>-115</b></div></div>%s</div>'''
feed("21-result-won", '''<div class="kick">Free play result</div><h1 class="h">This week&rsquo;s free play<br><span class="g">cashed.</span></h1>'''+PICK%'<div class="stamp won">WON</div>'+'''
<p class="p">Free signups got it before the game. Want next week&rsquo;s? Grab it free at tailjosh.com. Link in bio.</p>''')
feed("22-result-lost", '''<div class="kick">Free play result</div><h1 class="h">This week&rsquo;s free play<br><span class="g">missed.</span></h1>'''+PICK%'<div class="stamp lost">LOST</div>'+'''
<p class="p">I post the misses too. I lose some, I win more, and the Global Top 0.1% rank shows it. Next week&rsquo;s free play is on the way.</p>''')

story("s11-result-won", '''<div class="mid"><div class="kick">This week&rsquo;s free play</div><h1 class="h"><span class="g">Cashed.</span></h1>'''+PICK%'<div class="stamp won">WON</div>'+'''
<p class="p">Free signups got it before the game. Get next week&rsquo;s.</p><div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')

LOCK = '''<div class="pick locked"><div class="lg">Tonight&rsquo;s game</div><div class="mu blur">Xxxxxxx Xxx Xxxxx <span>vs</span> Xxx Xxxx Xxxxxxx</div>
<div class="row"><div><small>The play</small><b class="blur">Xxx Xxxxx XX</b></div><div class="r"><small>Odds</small><b class="blur">-1XX</b></div></div><div class="lockbadge">&#128274; Free signups only</div></div>'''
feed("23-freeplay-out", '''<div class="kick">This week&rsquo;s free play</div><h1 class="h">It&rsquo;s out.<br><span class="g">Not too late.</span></h1>'''+LOCK+'''
<p class="p">The game is tonight. Drop your number or email at tailjosh.com and get it before the game. Free. Link in bio.</p>''')
story("s12-freeplay-out", '''<div class="mid"><div class="kick">This week&rsquo;s free play</div><h1 class="h xl">It&rsquo;s out.<br><span class="g">Not too late.</span></h1>'''+LOCK+'''
<p class="p">Game&rsquo;s tonight. Get it free.</p><div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')


UFCBOX = '<div class="ufcbox"><div class="ul">UFC 335 &middot; tomorrow</div><div class="ut">Big card. Subscribers get my plays.</div><div class="us">Start the 3-day free trial. Christmas sale: 50% off your first month.</div></div>'
feed("24-ufc334", '''<div class="kick">Recent win &middot; Dec 2026 &middot; UFC 334</div><h1 class="big sm">UFC 334 combo:<br><span class="g">2 for 2.</span></h1>
<div class="sub">Riley + Machado Garry. Both won. $356.75 &rarr; $1,082.79.</div>
<div class="slipwrap" style="width:700px"><img class="slip" src="src/ufc334-combo.jpg"></div>'''+UFCBOX+'''
<div class="honest">I lose some too. The Global Top 0.1% rank says I win more.</div>''', "slipp")
story("s13-ufc335", '''<div class="mid"><div class="kick">Last weekend &middot; UFC 334</div><h1 class="h xl"><span class="g">2 for 2</span><br>on the combo.</h1>
<div class="slipwrap" style="width:860px"><img class="slip" src="src/ufc334-combo.jpg"></div>'''+UFCBOX+'''<div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')

exec(open('winposts.py').read())
exec(open('ufc335.py').read())
exec(open('resultcards.py').read())
exec(open('nfl.py').read())
exec(open('win1213.py').read())
# ---------- stories ----------
story("s1-freeplay", '''<div class="mid"><div class="kick">This week</div><h1 class="h xl">Free play<br><span class="g">drops this week.</span></h1>
<p class="p">Tap the link. Drop your number or email. That's it.</p><div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')
story("s2-how", '''<div class="mid"><div class="kick">How it works</div><h1 class="h">One play a day.</h1>
<div class="steps"><div class="st"><b>01</b><div><h3>Start free</h3><p>Weekly free play or 3-day trial.</p></div></div>
<div class="st"><b>02</b><div><h3>1 PM ET</h3><p>The play hits your phone and inbox.</p></div></div>
<div class="st"><b>03</b><div><h3>Tail it</h3><p>Or don't. Cancel anytime.</p></div></div></div></div>''')
story("s3-trial", '''<div class="mid"><div class="kick">New here?</div><h1 class="h xl">3 days.<br><span class="g">Free.</span></h1>
<p class="p">Every play I bet, texted to you. Then $30/mo, or Premium for more plays. Cancel before day 3 and pay nothing.</p><div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')
story("s4-win", '''<div class="mid"><div class="kick">Recent win &middot; Nov 2026</div><h1 class="big">$1K &rarr; <span class="g">$8.61K</span></h1>
<div class="slipwrap" style="width:820px">'''+slip("eagles-commanders.png")+'''</div><p class="p c">Recent win. I lose some too. The Top 0.1% rank says I win more.</p></div>''')
story("s5-review", '''<div class="mid"><div class="q">&ldquo;</div><p class="quote">I made back the cost of my entire annual subscription on my very first day betting with Josh.</p>
<div class="who"><span class="av">D</span><div><b>Deon</b><small>Annual member before launch</small></div></div></div>''', "rev")

# ---------- highlight covers + avatar ----------
covers = [("hl-wins", '<svg viewBox="0 0 24 24"><path d="M7 4h10v4a5 5 0 0 1-10 0V4Z M7 6H4a3 3 0 0 0 3 4 M17 6h3a3 3 0 0 1-3 4 M12 13v4 M8 20h8"/></svg>', "Wins"),
          ("hl-reviews", '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/></svg>', "Reviews"),
          ("hl-how", '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5Z M8 9h8 M8 12h5"/></svg>', "How it works"),
          ("hl-free", '<svg viewBox="0 0 24 24"><path d="M4 10h16v10H4z M3 7h18v3H3z M12 7v13 M12 7c-2-4-6-3-5 0 M12 7c2-4 6-3 5 0"/></svg>', "Free play")]
for id, svg, label in covers:
    frames.append((id, "story", f'<div class="frame story cover" id="{id}"><div class="ring">{svg}</div></div>'))
frames.append(("avatar", "sq", '<div class="frame sq avatar" id="avatar"><div class="mono"><span>T</span><span class="g">J</span></div></div>'))

css = open("style.css").read()
open("build.html", "w").write(f'<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>' + "".join(f for _, _, f in frames) + "</body></html>")
json.dump([i for i, _, _ in frames], open("ids.json", "w"))
