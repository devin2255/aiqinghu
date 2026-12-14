using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace AiqinghuDesktop
{
    // No PCM crosses the WebView boundary. Only short-lived energy and timing
    // estimates are retained, including when the default output changes.
    internal sealed class MusicSignal
    {
        public bool available;
        public bool playing;
        public double bpm;
        public double energy;
        public double bass;
        public int beat;
    }

    internal sealed class MusicMeter
    {
        private readonly int window;
        private readonly double alpha;
        private readonly double[] onsets = new double[300];
        private int count, tick, sinceBeat = 100, beats, quiet;
        private double low, sum, sub, average, floor, confidence, tempo = 96, energy;
        private bool active, rhythmic;
        private double peak;

        internal MusicMeter(int rate)
        {
            window = rate / 50;
            alpha = 1 - Math.Exp(-2 * Math.PI * 170 / rate);
        }

        internal void Sample(double value)
        {
            low += alpha * (value - low);
            sum += value * value;
            sub += low * low;
            if (++count < window) return;
            double rms = Math.Sqrt(sum / count), bass = Math.Sqrt(sub / count);
            count = 0;
            sum = sub = 0;
            double strength = bass + rms * .32;
            double rise = Math.Max(0, (strength - average) / (.00065 + average));
            average += .14 * (strength - average);
            floor += .025 * (rms - floor);
            energy += .16 * (Math.Min(1, rms / (.004 + floor * 1.65)) - energy);
            onsets[tick % onsets.Length] = Math.Min(.55, rise);
            tick++;
            sinceBeat++;
            if (rms > .001 && rise > .18 && sinceBeat >= 13)
            {
                peak = Math.Min(1, bass / (.001 + rms) * Math.Min(1, rise));
                beats++;
                sinceBeat = 0;
            }
            quiet = rms < .0006 ? quiet + 1 : 0;
            // Long enough to reject notifications. Require repeated attacks
            // or sustained music with bass and dynamics, not a constant tone.
            bool musical = rms > .0008 && sinceBeat < 68 && bass > .045 * rms;
            confidence = Math.Max(0, Math.Min(180, confidence + (musical ? 1 : -.8)));
            if (tick % 25 == 0 && tick >= 100 && quiet < 95) EstimateTempo();
            if (confidence >= 102 && beats >= 4 && rhythmic) active = true;
            if (quiet >= 95 || confidence < 12)
            {
                active = false;
                if (quiet == 95)
                {
                    confidence = 0; beats = 0; tempo = 96; rhythmic = false;
                    Array.Clear(onsets, 0, onsets.Length);
                }
            }
        }

        private void EstimateTempo()
        {
            // Autocorrelation of normalized attacks over six seconds. Give a
            // small preference to the current pulse to avoid half-time jumps.
            int n = Math.Min(tick, onsets.Length);
            double best = .23, chosen = tempo;
            // A soft piano or string arrangement may emphasize the bar more
            // than individual beats. Fold longer periods into the same range.
            for (int lag = 17; lag <= Math.Min(n / 2, 184); lag++)
            {
                double xy = 0, xx = 0, yy = 0;
                for (int j = 1; j <= n - lag; j++)
                {
                    double a = onsets[(tick - j) % onsets.Length];
                    double b = onsets[(tick - j - lag) % onsets.Length];
                    xy += a * b; xx += a * a; yy += b * b;
                }
                double score = xy / Math.Sqrt(.001 + xx * yy);
                double period = lag;
                while (period > 46) { period *= .5; score *= .93; }
                if (Math.Abs(3000.0 / period - tempo) < 6) score *= 1.08;
                if (score > best) { best = score; chosen = 3000.0 / period; }
            }
            rhythmic = best > .33;
            tempo += (chosen - tempo) * .38;
        }

        internal MusicSignal Read()
        {
            return new MusicSignal { available = true, playing = active, bpm = Math.Round(tempo, 1),
                energy = Math.Round(energy, 3), bass = peak, beat = beats };
        }
    }

    internal sealed class MusicMonitor : IDisposable
    {
        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class DeviceEnumerator { }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IDevices
        {
            void EnumAudioEndpoints(int flow, int mask, out IntPtr collection);
            void GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IDevice
        {
            void Activate(ref Guid iid, int context, IntPtr parameters, [MarshalAs(UnmanagedType.IUnknown)] out object value);
            void OpenPropertyStore(int access, out IntPtr store);
            void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        }

        [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IClient
        {
            void Initialize(int mode, uint flags, long duration, long period, IntPtr format, IntPtr session);
            void GetBufferSize(out uint frames);
            void GetStreamLatency(out long latency);
            void GetCurrentPadding(out uint padding);
            void IsFormatSupported(int mode, IntPtr format, out IntPtr closest);
            void GetMixFormat(out IntPtr format);
            void GetDevicePeriod(out long normal, out long min);
            void Start();
            void Stop();
            void Reset();
            void SetEventHandle(IntPtr handle);
            void GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
        }

        [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ICapture
        {
            void GetBuffer(out IntPtr data, out uint frames, out uint flags, IntPtr position, IntPtr clock);
            void ReleaseBuffer(uint frames);
            void GetNextPacketSize(out uint frames);
        }

        private readonly Thread worker;
        private volatile bool stopped;
        private volatile MusicSignal latest = new MusicSignal();
        internal MusicSignal Latest { get { return latest; } }

        internal MusicMonitor()
        {
            worker = new Thread(Run) { IsBackground = true, Name = "Lake music pulse" };
            worker.SetApartmentState(ApartmentState.MTA);
            worker.Start();
        }

        private static void Release(object obj)
        {
            if (obj != null && Marshal.IsComObject(obj)) Marshal.ReleaseComObject(obj);
        }

        private static string DefaultId(IDevices devices)
        {
            IDevice device = null;
            try
            {
                devices.GetDefaultAudioEndpoint(0, 1, out device);
                string id; device.GetId(out id); return id;
            }
            finally { Release(device); }
        }

        private void Run()
        {
            while (!stopped)
            {
                try { Listen(); }
                catch (Exception ex)
                {
                    Debug.WriteLine(ex.Message);
                    latest = new MusicSignal();
                    for (int i = 0; i < 30 && !stopped; i++) Thread.Sleep(100);
                }
            }
        }

        private void Listen()
        {
            IDevices devices = null;
            IDevice device = null;
            IClient client = null;
            ICapture capture = null;
            IntPtr format = IntPtr.Zero;
            bool started = false;
            try
            {
                devices = (IDevices)new DeviceEnumerator();
                devices.GetDefaultAudioEndpoint(0, 1, out device); // eRender, eMultimedia
                string id; device.GetId(out id);
                Guid iid = typeof(IClient).GUID;
                object value;
                device.Activate(ref iid, 23, IntPtr.Zero, out value);
                client = (IClient)value;
                client.GetMixFormat(out format);
                int kind = (ushort)Marshal.ReadInt16(format);
                int channels = Marshal.ReadInt16(format, 2), rate = Marshal.ReadInt32(format, 4);
                int stride = Marshal.ReadInt16(format, 12), bits = Marshal.ReadInt16(format, 14);
                if (kind == 65534 && Marshal.ReadInt16(format, 16) >= 22) kind = Marshal.ReadInt32(format, 24);
                if (rate < 8000 || rate > 384000 || channels < 1 || channels > 32 ||
                    stride != channels * (bits / 8) || !((kind == 3 && bits == 32) ||
                    (kind == 1 && (bits == 16 || bits == 24 || bits == 32))))
                    throw new NotSupportedException("Unsupported output mix format");
                // Shared WASAPI render loopback. Never open an input endpoint.
                client.Initialize(0, 0x00020000, 2000000, 0, format, IntPtr.Zero);
                iid = typeof(ICapture).GUID;
                client.GetService(ref iid, out value);
                capture = (ICapture)value;
                var meter = new MusicMeter(rate);
                var data = new byte[rate * stride / 4];
                client.Start(); started = true;
                var clock = Stopwatch.StartNew();
                long lastPacket = 0, check = 0, publish = -100;
                while (!stopped)
                {
                    uint size;
                    capture.GetNextPacketSize(out size);
                    while (size > 0 && !stopped)
                    {
                        uint frames, flags;
                        IntPtr ptr;
                        capture.GetBuffer(out ptr, out frames, out flags, IntPtr.Zero, IntPtr.Zero);
                        try
                        {
                            int bytes = checked((int)frames * stride);
                            if (bytes > data.Length) throw new InvalidOperationException("Invalid audio packet");
                            bool silent = (flags & 2) != 0 || ptr == IntPtr.Zero;
                            if (!silent) Marshal.Copy(ptr, data, 0, bytes);
                            for (int pos = 0; pos < bytes; pos += stride)
                            {
                                double sample = 0;
                                if (!silent)
                                {
                                    for (int c = 0; c < Math.Min(channels, 2); c++)
                                    {
                                        int k = pos + c * (bits / 8);
                                        if (kind == 3) sample += BitConverter.ToSingle(data, k);
                                        else if (bits == 16) sample += BitConverter.ToInt16(data, k) / 32768.0;
                                        else if (bits == 32) sample += BitConverter.ToInt32(data, k) / 2147483648.0;
                                        else sample += ((data[k] << 8) | (data[k+1] << 16) | (data[k+2] << 24)) / 2147483648.0;
                                    }
                                }
                                meter.Sample(sample / Math.Min(channels, 2));
                            }
                            Array.Clear(data, 0, bytes);
                            lastPacket = clock.ElapsedMilliseconds;
                        }
                        finally { capture.ReleaseBuffer(frames); }
                        capture.GetNextPacketSize(out size);
                    }
                    long now = clock.ElapsedMilliseconds;
                    // WASAPI stops issuing packets when every audio session is idle.
                    if (now - lastPacket > 150)
                    {
                        for (int i = 0; i < Math.Min(2200, now - lastPacket) * rate / 1000; i++) meter.Sample(0);
                        lastPacket = now;
                    }
                    if (now - publish >= 45) { latest = meter.Read(); publish = now; }
                    if (now - check > 1800)
                    {
                        if (id != DefaultId(devices)) return;
                        check = now;
                    }
                    Thread.Sleep(latest.playing ? 18 : 35);
                }
            }
            finally
            {
                if (started) try { client.Stop(); } catch (COMException) { }
                if (format != IntPtr.Zero) Marshal.FreeCoTaskMem(format);
                Release(capture); Release(client); Release(device); Release(devices);
                latest = new MusicSignal();
            }
        }

        public void Dispose() { stopped = true; }
    }
}
