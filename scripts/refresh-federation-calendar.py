"""Generate dated road, cross and trail fixtures from FFA, FIDAL and RFEA.

Install lxml and pdftotext. Fetches public calendar pages at limited concurrency.
Pass a cache directory to reuse successfully downloaded source snapshots.
Organizer overrides live separately; this script never invents missing distances.
"""
import argparse
import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

from lxml import html

YEAR = 2027
ROOT = Path(__file__).resolve().parents[1]
SPAIN = 'https://atletismorfea.es/sites/default/files/2026-11/210-2026%20Proyecto%20calendario%202027.pdf'
MONTHS = 'Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre'.split()

def plain(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[^\W_]+', s))

def iso(month, day):
    return date(YEAR, int(month), int(day)).isoformat()

def write_race(name, start, place, source, url, end=None, distances=(), provisional=False):
    item = dict(name=' '.join(name.split()), date=start, place=' '.join(place.split()), source=source, officialUrl=url)
    if end and end != start:
        item['endDate'] = end
    if distances:
        item['distancesM'] = sorted(set(distances))
    if provisional:
        item['provisionalDate'] = True
    return item

def fixtures_ffa(blob):
    tree = html.parse(str(blob), parser=html.HTMLParser(encoding='UTF-8'))
    for tr in tree.xpath('//tr[count(td)>6 and td/a[starts-with(@href,"/competitions/")]]'):
        td = tr.xpath('./td')
        kind = td[3].text_content()
        if 'Running' not in kind or 'non officielle' in kind.lower():
            continue
        anchors = td[0].xpath('./a/@href')
        # Date links carry separate start and end, including cross-month weekends.
        qs = parse_qs(urlsplit(anchors[0]).query.lower()) if anchors else {}
        try:
            if qs['frmdate_a1'] != [str(YEAR)]:
                continue
            start = iso(qs['frmdate_m1'][0], qs['frmdate_j1'][0])
            end = iso(qs['frmdate_m2'][0], qs['frmdate_j2'][0]) if qs['frmdate_a2'] == [str(YEAR)] else None
        except (KeyError, ValueError):
            continue
        name = td[1].text_content().strip()
        city = (td[2].text or '').strip()
        if not name or not city or city.casefold() in {'a déterminer', 'à déterminer'} or 'Hors France' in td[4].text_content() or re.match(r'^\s*(?:annul[eé]|report[eé])\b', name, re.I):
            continue
        url = tr.xpath('./td/a[starts-with(@href,"/competitions/")]/@href')[0]
        yield write_race(name, start, f'{city}, France', 'FFA', urljoin('https://www.athle.fr',url), end)

def fixtures_fidal(blob, month):
    tree = html.parse(str(blob), parser=html.HTMLParser(encoding='UTF-8'))
    for tr in tree.xpath('//tr[td/a[contains(@href,"/calendario/")]]'):
        td = tr.xpath('./td')
        if len(td) < 6 or plain(td[4].text_content()) not in {'strada','ultramaratona','trail','ultramaratona trail','montagna','montagna trail','cross'}:
            continue
        date_text = td[1].text_content().strip()
        times = re.findall(r'(\d{1,2})/(\d{2})', date_text)
        if not times or int(times[0][1]) != month:
            continue
        try:
            start = iso(times[0][1], times[0][0])
            end = iso(times[-1][1], times[-1][0])
            # FIDAL can write month-long calendars as text; don't publish indefinite fixtures.
            if (date.fromisoformat(end) - date.fromisoformat(start)).days not in range(8):
                continue
        except ValueError:
            continue
        a = td[3].xpath('./a')[0]
        if re.match(r'^\s*(?:annullat[ao]|rinviat[ao]|cancellat[ao])\b', a.text_content(), re.I):
            continue
        place = td[5].text_content().strip()
        if not place or plain(place) in {'sedi varie', 'da assegnare', 'sede da definire'} or place == '--':
            continue
        distances = []
        for raw in td[3].xpath('./font/text()'):
            if m := re.fullmatch(r'\s*(\d+(?:[.,]\d+)?)\s*(km|m)\s*', raw, re.I):
                value = round(float(m[1].replace(',','.')) * (1000 if m[2].lower()=='km' else 1))
                if 0 < value <= 400000:
                    distances.append(value)
        yield write_race(a.text_content(), start, f'{place}, Italy', 'FIDAL', a.get('href'), end, distances)

def fixtures_rfea(blob):
    content = subprocess.check_output(['pdftotext', '-layout', str(blob), '-'], text=True)
    month = 0
    for line in content.splitlines():
        if line.strip() in MONTHS:
            month = MONTHS.index(line.strip())+1
        if not month:
            continue
        m = re.fullmatch(r'\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s+(?:Ruta|Trail Running|Campo a Través)\s{2,}(.+?)\s{2,}\S.*?\s{2,}(.+?)\s*', line)
        if not m or plain(m[4]) in {'a designar', 'a determinar'}:
            continue
        # The Spanish national draft also mentions international championships abroad.
        if re.search(r'\([A-Z]{3}\)$',m[4]) or any(word in m[3] for word in ('Campeonato del Mundo','Campeonato de Europa','Copa Europa')):
            continue
        try:
            start = iso(month,m[1])
            end = iso(month,m[2]) if m[2] else None
        except ValueError:
            continue
        yield write_race(m[3],start,f'{m[4]}, Spain','RFEA',SPAIN,end,provisional=True)

def fixtures_wmm(cache):
    home = 'https://www.worldmarathonmajors.com/races'
    url = home
    seen = set()
    for page in range(1,21):
        if url in seen or urlsplit(url).netloc != urlsplit(home).netloc:
            raise ValueError(f'Unexpected World Marathon Majors pagination: {url}')
        seen.add(url)
        blob = cache / ('wmm.html' if page == 1 else f'wmm{page}.html')
        fetch((blob,url))
        tree = html.parse(str(blob), parser=html.HTMLParser(encoding='UTF-8'))
        rows = tree.xpath('//*[@data-race="true" and @data-date]')
        if not rows:
            raise ValueError(f'Empty World Marathon Majors calendar page: {url}')
        for row in rows:
            # The HTML includes hidden canceled/postponed/TBD labels on every card.
            if row.xpath('.//*[contains(@class,"race-list-postponed") and not(contains(@class,"w-condition-invisible"))]'
                         ' | .//*[contains(@class,"race-list-tbd") and not(contains(@class,"w-condition-invisible"))]'):
                continue
            dates = row.xpath('.//*[contains(@class,"race-list__date-sort")]/text()')
            start = dates[0].strip() if dates else ''
            name = row.get('data-race-name','').strip()
            city = row.get('data-city','').strip()
            country = row.get('data-country','').strip()
            site = row.get('data-url','').strip()
            if name and city and country and start.startswith(f'{YEAR}-') and re.fullmatch(r'\d{4}-\d{2}-\d{2}',start):
                parsed = urlsplit(site)
                if parsed.scheme not in {'http','https'} or not parsed.hostname:
                    continue
                yield write_race(name,start,f'{city}, {country}','AbbottWMM',site)
        links = tree.xpath('//a[contains(@class,"w-pagination-next")]/@href')
        if not links:
            return
        url = urljoin(home,links[0])
    raise ValueError('World Marathon Majors calendar exceeded expected pagination')

def jobs(cache):
    for m in range(1,13):
        ffa = dict(frmpostback='true',frmbase='calendrier',frmmode=1,frmespace=0,frmsaisonffa=YEAR+(m>=9),frmdate1=iso(m,1),
                   frmdate2=iso(m,calendar.monthrange(YEAR,m)[1]),frmtype1='Running')
        fidal = dict(anno=YEAR,livello='COD',mese=m,new_categoria='',new_regione='',new_tipo=0,submit='Invia')
        yield cache / f'fr{m:02}{YEAR+(m>=9)}.html', 'https://www.athle.fr/bases/liste.aspx?' + urlencode(ffa)
        yield cache / f'it{m:02}.html', 'https://www.fidal.it/calendario.php?' + urlencode(fidal)
    yield cache/'es.pdf', SPAIN

def fetch(pair):
    target, url = pair
    if target.exists() and target.stat().st_size:
        return
    temp = target.with_suffix('.partial')
    subprocess.run(['curl','-fLsS','--max-time','35','--retry','2',url,'-o',str(temp)],check=True)
    temp.replace(target)

def produce(cache):
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(fetch,jobs(cache)))
    by_key = {}
    for fixture in [*fixtures_rfea(cache/'es.pdf'),
                    *(row for m in range(1,13) for row in fixtures_ffa(cache/f'fr{m:02}{YEAR+(m>=9)}.html')),
                    *(row for m in range(1,13) for row in fixtures_fidal(cache/f'it{m:02}.html',m)),
                    *fixtures_wmm(cache)]:
        key = (fixture['date'],plain(fixture['name']))
        # Preserve a single edition if the federation separately lists its individual distances.
        if key in by_key:
            prev = by_key[key]
            distances = sorted(set(prev.get('distancesM',[]) + fixture.get('distancesM',[])))
            if distances:
                prev['distancesM'] = distances
        else:
            by_key[key] = fixture
    rows = sorted(by_key.values(),key=lambda x:(x['date'], plain(x['name'])))
    counts = {src:sum(r['source']==src for r in rows) for src in ('FFA','FIDAL','RFEA','AbbottWMM')}
    if any(counts[src] < threshold for src,threshold in [('FFA',500),('FIDAL',70),('RFEA',35),('AbbottWMM',200)]):
        raise SystemExit(f'Source markup or coverage changed; not writing incomplete snapshot: {counts}')
    (ROOT/'src/data/race-calendar-federations.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':'))+'\n')
    print(counts)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path)
    args = parser.parse_args()
    if args.cache:
        args.cache.mkdir(parents=True,exist_ok=True)
        produce(args.cache)
    else:
        with tempfile.TemporaryDirectory() as work:
            produce(Path(work))
