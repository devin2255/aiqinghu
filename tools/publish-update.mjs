// Publish only the installed release's GitHub-computed metadata. A re-run
// must never point at the hash of a different, locally rebuilt installer.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const repo = 'devin2255/aiqinghu';
const name = 'Aiqinghu-Setup-x64.exe';

export function manifest(release, version) {
  const tag = 'v' + version;
  if (!/^v\d+\.\d+\.\d+$/.test(tag) || release.tag_name !== tag ||
      release.draft !== false || release.prerelease !== false)
    throw Error('Refusing to publish a release that is not latest and stable');
  const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + name;
  const asset = release.assets.find(a => a.name === name);
  if (!asset || asset.browser_download_url !== url || !Number.isSafeInteger(asset.size) ||
      asset.size <= 0 || asset.size > 64*1024*1024 || !/^sha256:[0-9a-f]{64}$/i.test(asset.digest))
    throw Error('Missing or invalid release asset');
  return {tag_name: tag, draft:false, prerelease:false,
    assets:[{name, size:asset.size, digest:asset.digest, browser_download_url:url}]};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.GITHUB_REPOSITORY !== repo || process.env.GITHUB_REF !== 'refs/heads/main')
    throw Error('Only run from the official release workflow');
  const git = (...args) => execFileSync('git', args, {encoding:'utf8'}).trim();
  const api = (path, payload) => JSON.parse(execFileSync('gh',
    ['api','repos/' + repo + '/' + path, ...(payload ? ['--method','PUT','--input','-'] : [])],
    {encoding:'utf8',input:payload ? JSON.stringify(payload) : undefined}));
  const info = manifest(api('releases/latest'), JSON.parse(readFileSync('package.json')).version);
  const file = 'docs/update.json';
  const data = Buffer.from(JSON.stringify(info, null, 2) + '\n');
  // Only update the expected revision. Do not rewrite unrelated branch changes.
  const previous = git('ls-tree','HEAD','--',file).split(/\s+/)[2];
  if (!previous || !data.equals(readFileSync(file))) {
    api('contents/' + file, {branch:'main',sha:previous,
      message:'发布 ' + info.tag_name + ' 备用更新清单',content:data.toString('base64')});
  }
  const hash = createHash('sha256').update(readFileSync('dist/' + name)).digest('hex');
  if ('sha256:' + hash === info.assets[0].digest) console.log('Verified published installer ' + hash);
  else console.log('Existing release retained. The re-build differs from the published EXE.');
}
