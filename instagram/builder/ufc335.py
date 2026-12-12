UFCLOCK = '''<div class="pick locked"><div class="lg">UFC 335 &middot; Oliveira vs. Lopes card</div><div class="mu blur">Xxxxxxx Xxxxx <span>vs</span> Xxxx Xxxxxx</div>
<div class="row"><div><small>The play</small><b class="blur">Xxxxxxx ML</b></div><div class="r"><small>Odds</small><b class="blur">-1XX</b></div></div><div class="lockbadge">&#128274; Members only &middot; drops today</div></div>'''

feed("25-ufc335-today", '''<div class="todaytag">TODAY ONLY</div><div class="kick">UFC 335 &middot; Fight night</div>
<h1 class="h">My UFC picks<br><span class="g">hit phones today.</span></h1>''' + UFCLOCK + '''
<div class="ufcbox"><div class="ul">Start free</div><div class="ut">3 days free. Get tonight&rsquo;s picks.</div><div class="us">Then 50% off your first month (Christmas sale). Cancel anytime. Link in bio.</div></div>
<div class="honest">Last weekend: 2 for 2 on the UFC 334 combo.</div>''')

story("s14-ufc335-today", '''<div class="mid"><div class="todaytag">TODAY ONLY</div><div class="kick">UFC 335 &middot; Fight night</div>
<h1 class="h xl">UFC picks<br><span class="g">drop today.</span></h1>''' + UFCLOCK + '''
<div class="ufcbox"><div class="ul">Start free</div><div class="ut">3 days free. Get tonight&rsquo;s picks.</div><div class="us">Then 50% off your first month. Cancel anytime.</div></div>
<div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')

UFCOUT = UFCLOCK.replace('&#128274; Members only &middot; drops today','&#128274; Sent to members &middot; out now')

feed("26-ufc335-out", '''<div class="todaytag">JUST SENT</div><div class="kick">UFC 335 &middot; Tonight</div>
<h1 class="h">Today&rsquo;s UFC plays<br><span class="g">just went out.</span></h1>''' + UFCOUT + '''
<div class="ufcbox"><div class="ul">Not too late</div><div class="ut">3 days free. Get them now.</div><div class="us">Premium also has a +1150 long-shot sprinkle (small stake, just for fun). Then 50% off your first month. Link in bio.</div></div>''')

story("s15-ufc335-out", '''<div class="mid"><div class="todaytag">JUST SENT</div><div class="kick">UFC 335 &middot; Tonight</div>
<h1 class="h xl">UFC plays<br><span class="g">are out.</span></h1>''' + UFCOUT + '''
<div class="ufcbox"><div class="ul">Not too late</div><div class="ut">3 days free. Get them now.</div><div class="us">Premium includes a +1150 sprinkle. Then 50% off your first month.</div></div>
<div class="linkbox">LINK STICKER HERE &rarr; tailjosh.com</div></div>''')
