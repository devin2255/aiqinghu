using System.Collections.Generic;
using System.Text;
using System.Threading.Tasks;
using System;
using System.IO;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using AiqinghuDesktop;

class ReleaseUpdateTest
{
    static void Reject(Action act)
    {
        try { act(); } catch (InvalidDataException) { return; }
        throw new Exception("Invalid update accepted");
    }

    static async Task NetworkTests(byte[] bytes, Version current, string json)
    {
        var valid = Encoding.UTF8.GetBytes(json);
        var html = Encoding.UTF8.GetBytes("<html>login</html>");
        var bad = (byte[])bytes.Clone();
        bad[0] ^= 1;
        var mirror = ReleaseUpdate.Mirrors;
        var requests = new List<string>();
        Action<string> progress = msg => Console.WriteLine(msg);
        ReleaseUpdate.Fetch direct = (url, limit, timeout) => {
            requests.Add(url);
            return Task.FromResult(url == ReleaseUpdate.Api ? valid : bytes);
        };
        var update = await ReleaseUpdate.CheckAsync(progress, direct, current);
        await update.DownloadVerifiedAsync(progress, direct);
        if (requests.Count != 2 || requests[1] != update.Installer.browser_download_url)
            throw new Exception("Healthy direct path contacted a third party");

        ReleaseUpdate.Fetch raw = (url, limit, timeout) => {
            if (url == ReleaseUpdate.Manifest) return Task.FromResult(valid);
            throw new TaskCanceledException();
        };
        if ((await ReleaseUpdate.CheckAsync(progress, raw, current)) == null)
            throw new Exception("Project manifest unavailable");

        // Block all GitHub endpoints. One provider returns a fake version.
        ReleaseUpdate.Fetch blocked = (url, limit, timeout) => {
            if (url == ReleaseUpdate.Api) throw new TaskCanceledException();
            if (url == ReleaseUpdate.Manifest) throw new IOException("blocked");
            if (url == ReleaseUpdate.Cdn) return Task.FromResult(html);
            if (url.StartsWith(mirror[0]))
                return Task.FromResult(Encoding.UTF8.GetBytes(json.Replace("1.10.0", "9.9.9")));
            return Task.FromResult(valid);
        };
        update = await ReleaseUpdate.CheckAsync(progress, blocked, current);
        if (update.VersionNumber.ToString() != "1.10.0") throw new Exception("Mirror disagreement");
        if (await ReleaseUpdate.CheckAsync(progress, blocked, update.VersionNumber) != null)
            throw new Exception("Already current");
        ReleaseUpdate.Fetch lone = (url, limit, timeout) =>
            Task.FromResult(url.StartsWith(mirror[0]) ? valid : html);
        Reject(() => ReleaseUpdate.CheckAsync(progress, lone, current).GetAwaiter().GetResult());
        ReleaseUpdate.Fetch split = (url, limit, timeout) => {
            if (url.StartsWith(mirror[0])) return Task.FromResult(valid);
            if (url.StartsWith(mirror[1])) return Task.FromResult(Encoding.UTF8.GetBytes(
                json.Replace(update.Installer.digest, "sha256:" + new string('0', 64))));
            return Task.FromResult(html);
        };
        Reject(() => ReleaseUpdate.CheckAsync(progress, split, current).GetAwaiter().GetResult());
        requests.Clear();
        var result = await update.DownloadVerifiedAsync(progress, (url, limit, timeout) => {
            if (limit != bytes.Length || !url.EndsWith(update.Installer.browser_download_url))
                throw new Exception("Wrong installer or size");
            requests.Add(url);
            if (requests.Count == 1) return Task.FromResult(bad);
            if (requests.Count == 2) return Task.FromResult(html);
            if (requests.Count == 3) return Task.FromResult(bytes);
            throw new IOException();
        });
        if (requests.Count != 3 || !requests[0].StartsWith("https://gh") || result != bytes)
            throw new Exception("Corrupt download did not fall back");
        Reject(() => update.DownloadVerifiedAsync(progress, (url, limit, timeout) => Task.FromResult(bad)).GetAwaiter().GetResult());
        var origin = new Uri(mirror[0]);
        if (ReleaseUpdate.AllowedRedirect(origin, new Uri("http://github.com/")) ||
            ReleaseUpdate.AllowedRedirect(origin, new Uri("https://github.com.invalid/")) ||
            ReleaseUpdate.AllowedRedirect(origin, new Uri(mirror[1])) ||
            !ReleaseUpdate.AllowedRedirect(origin, new Uri("https://release-assets.githubusercontent.com/asset")))
            throw new Exception("Unexpected redirect policy");
        Console.WriteLine("Direct, blocked, split metadata, tamper, recovery and redirect tests passed.");
    }

    // Observe public transport availability after publishing. Never run the
    // retrieved bytes. CDN propagation is not a deterministic build assertion.
    static async Task ProbeRoute(ReleaseUpdate release, string prefix)
    {
        string label = prefix == "" ? "origin" : prefix;
        try
        {
            var meta = await ReleaseUpdate.ReadAsync(prefix == ReleaseUpdate.Cdn ? prefix : prefix + ReleaseUpdate.Manifest, 16384, 15);
            var check = ReleaseUpdate.Parse(Encoding.UTF8.GetString(meta), new Version(0,0));
            Console.WriteLine("LIVE manifest {0} {1}", label, check.VersionNumber);
        }
        catch (Exception ex) { Console.WriteLine("LIVE manifest {0} unavailable: {1}", label, ex.Message); }
        if (prefix == "" || prefix == ReleaseUpdate.Cdn) return;
        try
        {
            var data = await ReleaseUpdate.ReadAsync(prefix + release.Installer.browser_download_url, release.Installer.size, 40);
            release.Verify(data);
            Console.WriteLine("LIVE installer {0} verified {1} bytes", label, data.Length);
        }
        catch (Exception ex) { Console.WriteLine("LIVE installer {0} unavailable: {1}", label, ex.Message); }
    }

    static async Task ProbeLive()
    {
        var release = await ReleaseUpdate.CheckAsync(Console.WriteLine, null, new Version(0,0));
        Console.WriteLine("LIVE latest version {0}", release.VersionNumber);
        var checks = new List<Task> { ProbeRoute(release, ""), ProbeRoute(release, ReleaseUpdate.Cdn) };
        foreach (string prefix in ReleaseUpdate.Mirrors) checks.Add(ProbeRoute(release, prefix));
        await Task.WhenAll(checks);
    }

    static void Main(string[] args)
    {
        if (args[0] == "--live") { ProbeLive().GetAwaiter().GetResult(); return; }
        var bytes = File.ReadAllBytes(args[0]);
        var current = new Version("1.9.0");
        var asset = new ReleaseUpdate.Asset {
            name = ReleaseUpdate.AssetName, size = bytes.Length,
            browser_download_url = ReleaseUpdate.Releases + "/download/v1.10.0/" + ReleaseUpdate.AssetName
        };
        using (var sha = SHA256.Create())
            asset.digest = "sha256:" + BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
        var release = new ReleaseUpdate.Release { tag_name = "v1.10.0", draft = false, prerelease = false, assets = new[] { asset } };
        var serializer = new JavaScriptSerializer();
        Func<string> encode = () => serializer.Serialize(release);
        var update = ReleaseUpdate.Parse(encode(), current);
        if (update == null || update.VersionNumber.ToString() != "1.10.0") throw new Exception("Numeric version failure");
        update.Verify(bytes);
        NetworkTests(bytes, current, encode()).GetAwaiter().GetResult();
        bytes[0] ^= 1;
        Reject(() => update.Verify(bytes));
        if (ReleaseUpdate.Parse(encode(), new Version("1.10.0")) != null ||
            ReleaseUpdate.Parse(encode(), new Version("2.0.0")) != null) throw new Exception("Downgrade permitted");
        release.prerelease = true;
        Reject(() => ReleaseUpdate.Parse(encode(), current));
        release.prerelease = false;
        asset.browser_download_url = "https://example.org/changed.exe";
        Reject(() => ReleaseUpdate.Parse(encode(), current));
        asset.browser_download_url = update.Installer.browser_download_url;
        asset.digest = null;
        Reject(() => ReleaseUpdate.Parse(encode(), current));
        Console.WriteLine("Version order, stable-only, URL, digest and tamper checks passed.");
    }
}
