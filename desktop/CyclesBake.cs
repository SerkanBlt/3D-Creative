using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace DairePlanlayici.Desktop;

internal sealed class CyclesBake
{
    private CancellationTokenSource? current;
    private string? lastKey;
    private object? lastResult;

    public void Cancel() => current?.Cancel();

    private static string FindBlender()
    {
        var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Blender Foundation");
        if (Directory.Exists(root))
        {
            foreach (var folder in Directory.GetDirectories(root, "Blender *").OrderDescending())
            {
                var exe = Path.Combine(folder, "blender.exe");
                if (File.Exists(exe)) return exe;
            }
        }
        throw new InvalidOperationException("Blender bulunamadı. Blender 5.2 LTS’yi varsayılan konuma kurun.");
    }

    public async Task<object> Run(string scene)
    {
        Cancel();
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(scene)));
        if (lastKey == key && lastResult != null) return lastResult;
        var info = new ProcessStartInfo(FindBlender()) { UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true };
        using var source = new CancellationTokenSource(TimeSpan.FromMinutes(10));
        current = source;
        var token = source.Token;
        var job = Directory.CreateTempSubdirectory("CreativeBake-");
        try
        {
            await File.WriteAllTextAsync(Path.Combine(job.FullName, "scene.json"), scene, token);
            foreach (var arg in new[] { "-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1",
                "--python", Path.Combine(AppContext.BaseDirectory, "cycles.py"), "--", job.FullName })
                info.ArgumentList.Add(arg);
            using var process = Process.Start(info) ?? throw new InvalidOperationException("Blender başlatılamadı.");
            var log = process.StandardOutput.ReadToEndAsync();
            var errors = process.StandardError.ReadToEndAsync();
            using var registration = token.Register(() => {
                try { if (!process.HasExited) process.Kill(entireProcessTree: true); }
                catch (InvalidOperationException) { }
            });
            await process.WaitForExitAsync();
            await Task.WhenAll(log, errors);
            token.ThrowIfCancellationRequested();
            if (process.ExitCode != 0)
                throw new InvalidOperationException("Cycles hesaplaması başarısız. " +
                    (log.Result + errors.Result).Split('\n').LastOrDefault(l => l.Contains("Error:")));
            var image = await File.ReadAllBytesAsync(Path.Combine(job.FullName, "light.png"), token);
            var uv = await File.ReadAllTextAsync(Path.Combine(job.FullName, "uv.json"), token);
            var result = new { image, uv = JsonSerializer.Deserialize<float[]>(uv) };
            token.ThrowIfCancellationRequested();
            lastKey = key;
            return lastResult = result;
        }
        catch (OperationCanceledException) { throw new InvalidOperationException("Cycles işlemi durduruldu veya zaman aşımına uğradı."); }
        finally
        {
            if (current == source) current = null;
            try { job.Delete(true); } catch (IOException) { }
        }
    }
}
