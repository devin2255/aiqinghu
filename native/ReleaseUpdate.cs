using System;
using System.IO;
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
        private const string Api = "https://api.github.com/repos/devin2255/aiqinghu/releases/latest";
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
            public bool draft { get; set; }
            public bool prerelease { get; set; }
            public Asset[] assets { get; set; }
        }

        internal Version VersionNumber;
        internal Asset Installer;

        internal static ReleaseUpdate Parse(string json, Version current)
        {
            var release = new JavaScriptSerializer().Deserialize<Release>(json);
            if (release == null || release.draft || release.prerelease ||
                !Regex.IsMatch(release.tag_name ?? "", @"\Av[0-9]+\.[0-9]+\.[0-9]+\z"))
                throw new InvalidDataException("版本信息无效。");
            var version = new Version(release.tag_name.Substring(1));
            if (version <= current) return null;
            string expected = Releases + "/download/" + release.tag_name + "/" + AssetName;
            foreach (var asset in release.assets ?? new Asset[0])
            {
                if (asset.name == AssetName && asset.browser_download_url == expected &&
                    Regex.IsMatch(asset.digest ?? "", @"\Asha256:[a-fA-F0-9]{64}\z") &&
                    asset.size > 0 && asset.size <= MaxSize)
                    return new ReleaseUpdate { VersionNumber = version, Installer = asset };
            }
            throw new InvalidDataException("此版本暂未提供可验证的 Windows 安装包。");
        }

        private static HttpClient Client()
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            var client = new HttpClient { Timeout = TimeSpan.FromSeconds(90) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("Aiqinghu/" + Current);
            return client;
        }

        internal static async Task<ReleaseUpdate> CheckAsync()
        {
            using (var client = Client())
            {
                client.Timeout = TimeSpan.FromSeconds(20);
                client.MaxResponseContentBufferSize = 2 * 1024 * 1024;
                return Parse(await client.GetStringAsync(Api), Current);
            }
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

        internal async Task<string> DownloadAsync()
        {
            byte[] data;
            using (var client = Client())
            {
                client.MaxResponseContentBufferSize = Installer.size;
                data = await client.GetByteArrayAsync(Installer.browser_download_url);
            }
            Verify(data);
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
