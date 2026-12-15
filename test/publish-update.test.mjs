import assert from 'node:assert/strict';
import test from 'node:test';
import {manifest} from '../tools/publish-update.mjs';

test('fallback metadata contains exactly the canonical stable installer', () => {
  const name = 'Aiqinghu-Setup-x64.exe';
  const asset = {name, size:5123, digest:'sha256:' + 'a'.repeat(64),
    browser_download_url:'https://github.com/devin2255/aiqinghu/releases/download/v1.2.3/' + name};
  const base = {tag_name:'v1.2.3', draft:false, prerelease:false, assets:[asset]};
  assert.deepEqual(manifest({...base, assets:[{name:'LICENSE'}, {...asset, other:true}]}, '1.2.3'), base);
  for (const change of [{draft:true},{prerelease:true},{tag_name:'v1.2.4'},{assets:[]}])
    assert.throws(()=>manifest({...base,...change},'1.2.3'));
  for (const change of [{size:0},{size:2**30},{digest:null},{browser_download_url:'https://example.org/' + name}])
    assert.throws(()=>manifest({...base,assets:[{...asset,...change}]},'1.2.3'));
});
