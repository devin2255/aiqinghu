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

    static void Main(string[] args)
    {
        var bytes = File.ReadAllBytes(args[0]);
        var current = new Version("1.9.0");
        var asset = new ReleaseUpdate.Asset {
            name = ReleaseUpdate.AssetName, size = bytes.Length,
            browser_download_url = ReleaseUpdate.Releases + "/download/v1.10.0/" + ReleaseUpdate.AssetName
        };
        using (var sha = SHA256.Create())
            asset.digest = "sha256:" + BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
        var release = new ReleaseUpdate.Release { tag_name = "v1.10.0", assets = new[] { asset } };
        var serializer = new JavaScriptSerializer();
        Func<string> encode = () => serializer.Serialize(release);
        var update = ReleaseUpdate.Parse(encode(), current);
        if (update == null || update.VersionNumber.ToString() != "1.10.0") throw new Exception("Numeric version failure");
        update.Verify(bytes);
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
