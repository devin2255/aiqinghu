using System;
using System.IO;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace AiqinghuDesktop
{
    internal sealed class ReleaseUpdate
    {
        internal const string AssetName = "Aiqinghu-Setup-x64.exe";
        internal const string Releases = "https://github.com/devin2255/aiqinghu/releases";
        internal const string Api = "https://api.github.com/repos/devin2255/aiqinghu/releases/latest";
        internal const string Manifest = "https://raw.githubusercontent.com/devin2255/aiqinghu/main/docs/update.json";
        internal const string Cdn = "https://cdn.jsdelivr.net/gh/devin2255/aiqinghu@main/docs/update.json";
        internal static readonly string[] Mirrors = {
            "https://gh-proxy.org/", "https://ghfast.top/", "https://ghproxy.net/"
        };
        private const int MaxSize = 64 * 1024 * 1024;
        internal static readonly Version Current = new Version(Assembly.GetExecutingAssembly().GetName().Version.ToString(3));

        public sealed class Asset
        {
            public string name { get; set; }
            public string digest { get; set; }
            public long size { get; set; }
            public string browser_download_url { get; set; }
        }

        public sealed class Release
        {
            public string tag_name { get; set; }
            public bool? draft { get; set; }
            public bool? prerelease { get; set; }
            public Asset[] assets { get; set; }
        }

        internal Version VersionNumber;
        internal Asset Installer;
        private string preferred = "";
        internal delegate Task<byte[]> Fetch(string url, long limit, int seconds);

        internal static ReleaseUpdate Parse(string json, Version current)
        {
            var release = new JavaScriptSerializer().Deserialize<Release>(json);
            Version version;
            if (release == null || release.draft != false || release.prerelease != false ||
                !Regex.IsMatch(release.tag_name ?? "", @"\Av[0-9]+\.[0-9]+\.[0-9]+\z") ||
                !Version.TryParse(release.tag_name.Substring(1), out version) ||
                "v" + version != release.tag_name)
                throw new InvalidDataException("版本信息无效。");
            string expected = Releases + "/download/" + release.tag_name + "/" + AssetName;
            foreach (var asset in release.assets ?? new Asset[0])
            {
                if (asset != null && asset.name == AssetName && asset.browser_download_url == expected &&
                    Regex.IsMatch(asset.digest ?? "", @"\Asha256:[a-fA-F0-9]{64}\z") &&
                    asset.size > 0 && asset.size <= MaxSize)
                    return version <= current ? null : new ReleaseUpdate { VersionNumber = version, Installer = asset };
            }
            throw new InvalidDataException("此版本暂未提供可验证的 Windows 安装包。");
        }

        // Keep redirects inside the original service or GitHub's release storage.
        // A mirror cannot redirect another vote to its own metadata endpoint.
        internal static bool AllowedRedirect(Uri origin, Uri target)
        {
            if (target.Scheme != Uri.UriSchemeHttps || !target.IsDefaultPort || target.UserInfo.Length != 0) return false;
            string host = target.IdnHost;
            return host == origin.IdnHost || host.EndsWith("." + origin.IdnHost, StringComparison.OrdinalIgnoreCase)
                || host == "github.com" || host == "raw.githubusercontent.com"
                || host == "release-assets.githubusercontent.com" || host == "objects.githubusercontent.com";
        }

        internal static async Task<byte[]> ReadAsync(string url, long limit, int seconds)
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            var origin = new Uri(url);
            using (var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(seconds)))
            using (var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }))
            {
                client.MaxResponseContentBufferSize = limit;
                client.DefaultRequestHeaders.UserAgent.ParseAdd("Aiqinghu/" + Current);
                client.DefaultRequestHeaders.CacheControl = new System.Net.Http.Headers.CacheControlHeaderValue { NoCache = true };
                Uri next = origin;
                for (int hop = 0; hop < 6; hop++)
                {
                    using (var response = await client.GetAsync(next, deadline.Token).ConfigureAwait(false))
                    {
                        if (response.StatusCode == HttpStatusCode.OK)
                            return await response.Content.ReadAsByteArrayAsync().ConfigureAwait(false);
                        int status = (int)response.StatusCode;
                        var location = response.Headers.Location;
                        if (status < 300 || status >= 400 || location == null)
                            throw new HttpRequestException("HTTP " + status);
                        next = new Uri(next, location);
                        if (!AllowedRedirect(origin, next)) throw new InvalidDataException("更新线路重定向无效。");
                    }
                }
                throw new InvalidDataException("更新线路重定向次数过多。");
            }
        }

        private static async Task<ReleaseUpdate> Probe(Fetch get, string url, int seconds)
        {
            try
            {
                byte[] data = await get(url, url.EndsWith("/latest") ? 2097152 : 16384, seconds).ConfigureAwait(false);
                return Parse(Encoding.UTF8.GetString(data).TrimStart('\uFEFF'), new Version(0, 0));
            }
            catch (Exception error)
            {
                System.Diagnostics.Debug.WriteLine(new Uri(url).Host + " " + error.GetType().Name);
                return null;
            }
        }

        private bool Matches(ReleaseUpdate other)
        {
            return other != null && VersionNumber == other.VersionNumber && Installer.size == other.Installer.size &&
                String.Equals(Installer.digest, other.Installer.digest, StringComparison.OrdinalIgnoreCase);
        }

        internal static async Task<ReleaseUpdate> CheckAsync(Action<string> progress, Fetch get = null, Version current = null)
        {
            if (get == null) get = ReadAsync;
            current = current ?? Current;
            var direct = await Probe(get, Api, 5);
            if (direct != null) return direct.VersionNumber > current ? direct : null;

            progress("直连不可用，正在核对备用线路…");
            var probes = new List<Task<ReleaseUpdate>> { Probe(get, Manifest, 8), Probe(get, Cdn, 8) };
            foreach (string mirror in Mirrors)
                probes.Add(Probe(get, mirror + Manifest, 8));
            var replies = await Task.WhenAll(probes);
            // The project-owned raw manifest is authoritative. Otherwise require
            // two distinct services to agree, including the 'up to date' result.
            if (replies[0] != null && replies[0].VersionNumber >= current)
                return replies[0].VersionNumber == current ? null : replies[0];
            ReleaseUpdate best = null;
            for (int i = 1; i < replies.Length; i++)
            {
                var candidate = replies[i];
                if (candidate == null || (best != null && candidate.VersionNumber <= best.VersionNumber)) continue;
                for (int j = i + 1; j < replies.Length; j++)
                {
                    if (!candidate.Matches(replies[j])) continue;
                    best = candidate;
                    best.preferred = Mirrors[(i >= 2 ? i : j) - 2];
                    break;
                }
            }
            if (best == null || best.VersionNumber < current)
                throw new InvalidDataException("无法核实最新版本，备用线路可能尚未同步，请稍后重试。");
            return best.VersionNumber == current ? null : best;
        }

        internal void Verify(byte[] data)
        {
            using (var sha = SHA256.Create())
            {
                string actual = "sha256:" + BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "");
                if (data.LongLength != Installer.size || !actual.Equals(Installer.digest, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("安装包校验失败，已取消更新。");
            }
        }

        internal async Task<byte[]> DownloadVerifiedAsync(Action<string> progress, Fetch get)
        {
            var routes = new List<string> { preferred };
            foreach (string mirror in Mirrors) if (mirror != preferred) routes.Add(mirror);
            if (preferred != "") routes.Add("");
            bool invalid = false;
            foreach (string prefix in routes)
            {
                string label = prefix == "" ? "GitHub 直连" : new Uri(prefix).Host;
                progress("正在下载 v" + VersionNumber + " · " + label);
                try
                {
                    var bytes = await get(prefix + Installer.browser_download_url, Installer.size, prefix == "" ? 15 : 45);
                    Verify(bytes);
                    return bytes;
                }
                catch (Exception error)
                {
                    invalid |= error is InvalidDataException;
                    System.Diagnostics.Debug.WriteLine(label + " " + error.GetType().Name);
                }
            }
            if (invalid) throw new InvalidDataException("没有线路返回通过校验的安装包，已取消更新。");
            throw new IOException("直连及备用下载线路均不可用，请稍后重试。");
        }

        internal async Task<string> DownloadAsync(Action<string> progress)
        {
            byte[] data = await DownloadVerifiedAsync(progress, ReadAsync);
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "aiqinghu-desktop", "updates");
            Directory.CreateDirectory(folder);
            string path = Path.Combine(folder, "Aiqinghu-" + Guid.NewGuid().ToString("N") + ".exe");
            using (var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                await file.WriteAsync(data, 0, data.Length);
            return path;
        }

        internal static void Cleanup()
        {
            try
            {
                string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "aiqinghu-desktop", "updates");
                if (!Directory.Exists(folder)) return;
                foreach (var file in Directory.GetFiles(folder, "Aiqinghu-*.exe"))
                    if (Regex.IsMatch(Path.GetFileName(file), @"\AAiqinghu-[0-9a-f]{32}\.exe\z"))
                        try { File.Delete(file); } catch (IOException) { }
            }
            catch (Exception error) { System.Diagnostics.Debug.WriteLine(error); }
        }

    }
}
