import test from "node:test";
import assert from "node:assert/strict";
import places from "../web/china-cities.js";

const rows = places.all();
const locations = rows.filter(r => r.selectable);
test("each location is reachable by region and an unambiguous full path", () => {
  const regions = new Set(locations.map(r => r.region));
  assert.equal(regions.size, 34);
  const keys = new Set();
  for (const region of regions) {
    const results = places.search("", Infinity, region);
    assert.ok(results.length);
    for (const r of results) {
      assert.equal(r.region, region);
      assert.ok(r.latitude > 3 && r.latitude < 54 && r.longitude > 73 && r.longitude < 136);
      assert.ok(r.timezone);
      const key = r.context + r.fullName;
      assert.ok(!keys.has(key), key);
      keys.add(key);
      const hit = places.search(key, 1, region, r.group)[0];
      assert.equal(hit?.context + hit?.fullName, key);
      assert.equal(hit?.latitude, r.latitude);
      assert.equal(hit?.longitude, r.longitude);
    }
  }
  assert.equal(keys.size, locations.length);
  assert.ok(keys.size >= 3604);
});

test("county, banner, autonomous region and district searches cover short and full names", () => {
  for (const [query, full, admin] of [
    ["安徽省淮南市寿县", "寿县", "安徽 · 淮南市"],
    ["TJA", "田家庵区", "安徽 · 淮南市"],
    ["shouxian", "寿县", "安徽 · 淮南市"],
    ["新疆维吾尔自治区巴音郭楞蒙古自治州库尔勒市","库尔勒市","新疆 · 巴音郭楞蒙古自治州"],
    ["内蒙古鄂尔多斯准格尔旗", "准格尔旗", "内蒙古 · 鄂尔多斯市"],
    ["陕西西安长安区","长安区","陕西 · 西安市"],
    ["石家庄井陉矿区","井陉矿区","河北 · 石家庄市"],
    ["长春市朝阳区", "朝阳区", "吉林 · 长春市"],
    ["北京市朝阳区", "朝阳区", "北京市"],
    ["海南陵水", "陵水黎族自治县", "海南"],
  ]) {
    const hit = places.search(query, 1)[0];
    assert.equal(hit?.fullName, full, query);
    assert.equal(hit.context, admin, query);
  }
  const counties = rows.filter(r => r.level === 2 && r.timezone === "Asia/Shanghai" &&
    !["大柴旦行政委员会","加格达奇区"].includes(r.fullName));
  assert.ok(counties.length >= 2847);
  for (const q of ["和康县","和安县","岑岭县","草湖市"]) {
    assert.equal(places.search(q, 1)[0]?.fullName, q);
  }
  assert.deepEqual(places.search("寿县", Infinity, "河北"), []);
  assert.deepEqual(places.search("不存在的市县"), []);
});

test("Taiwan county and city names, traditional characters, Hong Kong and Macao", () => {
  const tw = places.search("", Infinity, "中国台湾");
  assert.equal(tw.filter(r => r.level === 1).length, 22);
  assert.equal(tw.filter(r => r.level === 2).length, 368);
  assert.ok(tw.every(r => r.timezone === "Asia/Taipei"));
  assert.equal(places.search("臺灣", Infinity).length, tw.length);
  assert.equal(places.search("", Infinity, "中国台湾", "台北市").length, 13);
  for (const [q, name] of [
    ["中國臺灣臺北市信義區","信义区"], ["臺灣省嘉義縣","嘉义县"], ["嘉義市","嘉义市"],
    ["新竹縣","新竹县"], ["新竹市","新竹市"], ["新北市板橋區","板桥区"],
    ["花蓮縣吉安鄉","吉安乡"], ["台東縣蘭嶼鄉","兰屿乡"], ["澎湖縣馬公市","马公市"],
    ["連江縣南竿鄉","南竿乡"], ["金門縣金城鎮","金城镇"], ["taipei","台北市"],
  ]) {
    const hit = places.search(q, 1)[0];
    assert.equal(hit?.fullName, name, q);
    assert.equal(hit.timezone, "Asia/Taipei", q);
  }
  assert.notEqual(places.search("新竹县", 1)[0].longitude, places.search("新竹市", 1)[0].longitude);
  assert.equal(places.search("香港油尖旺區", 1)[0]?.timezone, "Asia/Hong_Kong");
  assert.equal(places.search("澳門氹仔", 1)[0]?.timezone, "Asia/Macau");
});
