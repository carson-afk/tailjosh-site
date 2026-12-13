FOOTBALL = '''<svg class="fb" viewBox="0 0 300 180"><defs><linearGradient id="fbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a5a2c"/><stop offset="1" stop-color="#5b3016"/></linearGradient></defs>
<ellipse cx="150" cy="90" rx="140" ry="80" fill="url(#fbg)" stroke="#2b160a" stroke-width="4"/>
<path d="M40 52 Q150 20 260 52" fill="none" stroke="#f3ead8" stroke-width="7" opacity=".9"/><path d="M40 128 Q150 160 260 128" fill="none" stroke="#f3ead8" stroke-width="7" opacity=".9"/>
<line x1="95" y1="90" x2="205" y2="90" stroke="#f3ead8" stroke-width="7" stroke-linecap="round"/>
''' + "".join(f'<line x1="{x}" y1="76" x2="{x}" y2="104" stroke="#f3ead8" stroke-width="6" stroke-linecap="round"/>' for x in range(110,200,18)) + '</svg>'
NFLJ = jersey("JOSH", "1", "#1a1c22", "#0b0c10", "#ffc24a").replace("jg2","jgn")
FIELD = '<div class="yards">' + "".join(f'<div class="yl" style="top:{t}px"><span>{n}</span><span>{n}</span></div>' for t,n in [(170,"10"),(440,"20"),(710,"30"),(980,"40")]) + '</div>'
feed("27-nfl-sunday", FIELD + '''<div class="todaytag">TOMORROW &middot; NFL SUNDAY</div>
<h1 class="h">My NFL picks drop<br><span class="g">2 hours before kickoff.</span></h1>
<div class="nflrow"><div class="nj">''' + NFLJ + '''</div><div class="nr">''' + FOOTBALL + '''<div class="nbadge">&#128274; Members only<br><b>Sunday morning</b></div></div></div>
<div class="ufcbox"><div class="ul">Get them free</div><div class="ut">3 days free. Get tomorrow&rsquo;s picks.</div><div class="us">A notification right to your phone. Then 50% off your first month (Christmas sale, ends Dec 31). Cancel anytime. Link in bio.</div></div>''', "nflf")
