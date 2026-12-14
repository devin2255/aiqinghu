// GitHub exposes a cumulative download_count for each release asset.
// One UTC snapshot per day. No tracking code is shipped with the app.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const files = new Map([
  ['Aiqinghu-Setup-x64.exe', 'exe'],
  ['Aiqinghu-Windows-x64.exe', 'exe'],
  ['Aiqinghu-Windows-x64.zip', 'zip'],
]);

export async function totals(readPage) {
  const counts = {exe: 0, zip: 0};
  let found = false;
  for (let page = 1; ; page++) {
    const batch = await readPage(page);
    if (!Array.isArray(batch)) throw Error('Expected a list of releases');
    for (const release of batch) {
      if (release.draft || release.prerelease) continue;
      for (const asset of release.assets) {
        const key = files.get(asset.name);
        if (!key) continue;
        if (!Number.isSafeInteger(asset.download_count) || asset.download_count < 0)
          throw Error('Missing or invalid download_count');
        counts[key] += asset.download_count;
        found = true;
      }
    }
    if (batch.length < 100) break;
  }
  return found ? counts : null;
}

export function snapshot(history, day, counts) {
  if (!counts) return history;
  return [...history.filter(r => r.day !== day), {day, ...counts}].sort((a,b)=>a.day.localeCompare(b.day));
}

const sum = row => row.exe + row.zip;
const fmt = n => n.toLocaleString('en-US');
const time = row => Date.parse(row.day + 'T00:00:00Z');

export function chart(history) {
  const last = history.at(-1);
  const rows = history.filter(r => time(last)-time(r) < 90*86400000);
  const start = rows[0];
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 276" width="960" height="276" role="img" aria-labelledby="title">
<title id="title">爱情湖 · 近 90 天 Windows 安装包累计下载次数</title>
<defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#72dfc3" stop-opacity=".28"/><stop offset="1" stop-color="#72dfc3" stop-opacity=".01"/></linearGradient></defs>
<rect width="960" height="276" rx="18" fill="#0d3036"/>
<g font-family="system-ui, sans-serif" fill="#e6f8ef">
<text x="34" y="42" font-size="18" fill="#94dac9">累计下载 · Windows x64</text>
<text x="34" y="91" font-size="38" font-weight="700">${last?fmt(sum(last)):'—'}</text>
<text x="926" y="42" text-anchor="end" fill="#a4c8ca" font-size="16">${last?last.day+' UTC':'等待首个正式版本'}</text>`];
  if (last) out.push(`<text x="926" y="84" text-anchor="end" font-size="18">EXE  ${fmt(last.exe)}　 ·　 历史 ZIP  ${fmt(last.zip)}</text>`);
  if (rows.length < 2) {
    out.push(`<path stroke="#315459" d="M34 116H926"/>
<text x="480" y="185" text-anchor="middle" fill="#b2d1cf" font-size="19">${last?'首日数据已记录，下一次采集后显示曲线':'发布后每日采集 GitHub Releases 下载量'}</text>`);
  } else {
    const high = Math.max(1,...rows.map(sum));
    const points = rows.map(r => [
      90+836*(time(r)-time(start))/(time(last)-time(start)),
      225-104*sum(r)/high
    ].map(n=>n.toFixed(2)).join(','));
    for (const y of [121,173,225]) out.push(`<path d="M90 ${y}H926" stroke="#315459" stroke-dasharray="4 5"/>`);
    out.push(`<path d="M90 225L${points.join(' L')}L926 225Z" fill="url(#area)"/>
<polyline points="${points.join(' ')}" stroke="#77e5c7" stroke-linejoin="round" fill="none" stroke-width="3"/>
<circle cx="926" cy="${points.at(-1).split(',')[1]}" r="5" fill="#ffdc91"/>
<g font-size="15" fill="#b2d1cf"><text x="80" y="126" text-anchor="end">${fmt(high)}</text><text x="80" y="230" text-anchor="end">0</text>
<text x="90" y="254">${start.day}</text><text x="926" y="254" text-anchor="end">${last.day}</text></g>`);
  }
  return out.join('\n')+'\n</g></svg>\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = new URL('../docs/stats/', import.meta.url);
  const json = new URL('downloads.json', dir);
  let history = JSON.parse(readFileSync(json,'utf8'));
  if (!process.argv.includes('--render-only')) {
    const repo = process.env.GITHUB_REPOSITORY || 'devin2255/aiqinghu';
    const counts = await totals(async page => {
      const headers = { Accept:'application/vnd.github+json' };
      if (process.env.GH_TOKEN) headers.Authorization = 'Bearer '+process.env.GH_TOKEN;
      const response = await fetch('https://api.github.com/repos/'+repo+'/releases?per_page=100&page='+page,
        {headers, signal:AbortSignal.timeout(20000)});
      if (!response.ok) throw Error('GitHub Releases HTTP '+response.status);
      return response.json();
    });
    history = snapshot(history,new Date().toISOString().slice(0,10),counts);
    writeFileSync(json,JSON.stringify(history,null,2)+'\n');
  }
  writeFileSync(new URL('downloads.svg',dir),chart(history));
}
