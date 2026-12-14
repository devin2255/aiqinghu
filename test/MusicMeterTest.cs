using System;
using System.Threading;
using AiqinghuDesktop;

class MusicMeterTest
{
    static void Main()
    {
        foreach (int rate in new[] {44100, 48000})
        {
            var meter = new MusicMeter(rate);
            for (int i = 0; i < rate * 5; i++)
            {
                double t = (double)i / rate;
                meter.Sample(t < .25 ? .45 * Math.Sin(440 * Math.PI * t) : 0);
                if (i % 441 == 0 && meter.Read().playing) throw new Exception("Notification triggered dance");
            }
            for (int i = 0; i < rate * 6; i++)
                meter.Sample(.1 * Math.Sin(2 * Math.PI * 330 * i / rate));
            if (meter.Read().playing) throw new Exception("Constant tone triggered dance");
            for (int i = 0; i < rate * 3; i++) meter.Sample(0);
            for (int i = 0; i < rate * 9; i++)
            {
                double t = (double)i / rate;
                double kick = .35 * Math.Sin(2 * Math.PI * 70 * t) * Math.Exp(-18 * (t % .5));
                meter.Sample(.04 * Math.Sin(2 * Math.PI * 220 * t) + kick);
                if (i == rate && meter.Read().playing) throw new Exception("Started too soon");
            }
            var signal = meter.Read();
            Console.WriteLine("{0} Hz: playing={1}, bpm={2}, beats={3}", rate, signal.playing, signal.bpm, signal.beat);
            if (!signal.playing || signal.beat < 16 || Math.Abs(signal.bpm - 120) > 3 ||
                signal.bass <= 0 || signal.energy <= 0) throw new Exception("Beat detection failed");
            for (int i = 0; i < rate / 2; i++) meter.Sample(0);
            if (!meter.Read().playing) throw new Exception("Brief break stopped dance");
            for (int i = 0; i < rate * 2; i++) meter.Sample(0);
            if (meter.Read().playing) throw new Exception("Continued after silence");
        }
        using (var monitor = new MusicMonitor())
        {
            Thread.Sleep(500);
            Console.WriteLine("Default output available on runner: " + monitor.Latest.available);
        }
    }
}
