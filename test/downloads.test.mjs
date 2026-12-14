import test from 'node:test';
import assert from 'node:assert/strict';
import {totals,snapshot,chart} from '../tools/downloads.mjs';

test('only count official packages across pages, excluding drafts and prereleases', async()=>{
  const asset = (ext,n) => ({name:'Aiqinghu-Windows-x64.'+ext,download_count:n});
  const release = {assets:[asset('exe',3),asset('zip',5),asset('txt',7)]};
  const counts = await totals(async page => page===1
    ? [release,{...release,draft:true},...Array(98).fill({...release,prerelease:true})]
    : [{assets:[asset('exe',2)]}]);
  assert.deepEqual(counts,{exe:5,zip:5});
  assert.equal(await totals(async()=>[]),null);
  await assert.rejects(totals(async()=>[{assets:[asset('exe',null)]}]));
});
test('same-day corrections replace the sample and an empty history has no invented trend',()=>{
  const day='2026-01-01';
  const first=snapshot([],day,{exe:0,zip:1});
  assert.deepEqual(snapshot(first,day,{exe:1,zip:3}),[{day,exe:1,zip:3}]);
  assert.deepEqual(snapshot(first,day,null),first);
  assert.doesNotMatch(chart([]),/polyline|NaN/);
  assert.doesNotMatch(chart(first),/polyline|NaN/);
  const next=snapshot(first,'2026-01-02',{exe:0,zip:2});
  assert.match(chart(next),/polyline/);
  assert.doesNotMatch(chart(snapshot(next,'2026-05-01',{exe:1,zip:4})),/2026-01|NaN/);
});
test('include the Windows installer and keep historical v1 downloads',async()=>{
  const counts=await totals(async()=>[{assets:[
    {name:'Aiqinghu-Setup-x64.exe',download_count:11},
    {name:'Aiqinghu-Windows-x64.exe',download_count:3},
    {name:'Aiqinghu-Windows-x64.zip',download_count:2}
  ]}]);
  assert.deepEqual(counts,{exe:14,zip:2});
});
